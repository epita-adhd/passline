# Querying as a tenant

Use `TenantDatabase` (from `@epita-adhd/nest-tenancy`). It is provided by `TenantDatabaseModule`, so just inject it. Every read and write of a [tenant-scoped table](./migrations.md) goes through it.

## From a request

The client sends the tenant it is acting for in the `X-Tenant-Id` header. The middleware has stored it before your controller runs, so your code never reads the header:

```ts
@Injectable()
export class VenuesService {
  constructor(private readonly tenantDatabase: TenantDatabase) {}

  create(dto: CreateVenue) {
    return this.tenantDatabase.transaction((manager) =>
      manager.save(VenueEntity, { name: dto.name })
    );
  }

  list() {
    return this.tenantDatabase.transaction((manager) => manager.find(VenueEntity));
  }
}
```

`list()` returns the venues of the tenant in the header, and nothing else, with no `WHERE`.

What `transaction` does:

1. Takes the active tenant from `TenantContext.require()`. With no tenant it throws a `400` (`A tenant is required: send the X-Tenant-Id header`) and runs nothing.
2. Opens a TypeORM transaction.
3. Runs `SET LOCAL ROLE passline_tenant`, so the transaction gives up the superuser's power to ignore row-level security.
4. Runs `set_config('app.tenant_id', <id>, true)`. The `true` limits it to this transaction.
5. Calls your function with the transaction's `manager`, and commits (or rolls back if it throws).

The role and the tenant disappear with the transaction, so the pooled connection is clean for the next caller.

### Use the `manager`, for everything

```ts
await this.tenantDatabase.transaction(async (manager) => {
  const venues = manager.getRepository(VenueEntity); // a repository bound to this transaction
  await venues.save({ name: 'Arena' });
  await manager.createQueryBuilder(VenueEntity, 'v').getMany();
  await manager.query('SELECT count(*) FROM venues');
});
```

A repository injected with `@InjectRepository(VenueEntity)`, or a call on the `DataSource`, does **not** run in the tenant transaction. It connects as the superuser and sees every tenant. That is the one mistake the design cannot catch for you.

### Reading the tenant id

When you need the id itself, for a log line or an event payload, inject `TenantContext`:

```ts
const tenantId = this.tenantContext.require(); // throws 400 if there is none
const maybe = this.tenantContext.get(); // undefined for a platform-wide request
```

## Publishing events in the same transaction

`EventPublisher.publish` takes the same `manager`, so the event commits with the data, as the [outbox pattern](../rabbitmq/publishing.md) intends:

```ts
return this.tenantDatabase.transaction(async (manager) => {
  const event = await manager.save(EventEntity, { title: dto.title });
  await this.events.publish(manager, {
    type: EVENT_TYPES.EVENT_PUBLISHED,
    producer: 'catalog',
    payload: { tenantId: this.tenantContext.require(), eventId: event.id },
  });
  return event;
});
```

This works because the compose script gives the tenant role read and insert access to the `nest_outbox` tables. A rolled-back transaction drops the event too.

Put the `tenantId` in the payload of any event that another service must handle for that tenant: the consumer needs it (next section).

## Outside a request: events and jobs

An event handler or a scheduled job has no `X-Tenant-Id` header. Set the tenant yourself with `TenantContext.run`. Everything started inside it, including `TenantDatabase.transaction`, uses that tenant:

```ts
@EventPattern(EVENT_TYPES.EVENT_CANCELLED)
async onEventCancelled(@Payload() event: EventEnvelope<{ tenantId: string; eventId: string }>) {
  await this.tenantContext.run(event.payload.tenantId, () =>
    this.tenantDatabase.transaction((manager) =>
      this.inbox.process(manager, 'booking.event-cancelled', event, () =>
        this.orders.cancelAllFor(manager, event.payload.eventId),
      ),
    ),
  );
}
```

`run` keeps the correlation ID of the surrounding context, if there is one. The inbox record is written through the same `manager`, so it commits with your changes, as in [Receiving events](../rabbitmq/consuming.md).

The tenant comes from the event, which another of our services published, so it is trusted. The same goes for a tenant read from a database row, such as the event an attendee is booking. Never take a tenant id from a source a user controls without checking it.

## Platform-wide requests

A request with no `X-Tenant-Id` is valid: an attendee browsing events or checking their tickets acts across the platform. The middleware lets it through with no tenant.

`TenantDatabase` refuses to run without a tenant, so these requests do not use it:

- **Tables with no `tenant_id`** (users, push subscriptions): a plain repository.
- **Reads of tenant-scoped rows across tenants** (published events, a user's bookings and tickets): a plain repository in a provider dedicated to attendee queries, with explicit filters on `published`, an active tenant and `user_id`. It runs as the superuser, so no policy protects it: each filter needs a test.
- **An action on one tenant's data** (book, cancel, pay): find the tenant on the row the action targets, then use `TenantContext.run(row.tenantId, () => this.tenantDatabase.transaction(...))`, as for an event handler. Never take the tenant from the request.

Both are described, with an example, in [Who the tenant is](./resolution.md#attendees-and-requests-with-no-tenant).

## Errors you may get

| Response or error                                         | Cause                                                               |
| --------------------------------------------------------- | ------------------------------------------------------------------- |
| `400` `X-Tenant-Id must be a UUID`                        | The header is there but is not a UUID. Rejected before any handler. |
| `400` `A tenant is required: send the X-Tenant-Id header` | Code called `transaction` or `require()` with no tenant.            |
| `new row violates row-level security policy`              | Code tried to write a `tenant_id` other than the active tenant.     |
| `permission denied for table ...`                         | The table's migration did not `GRANT` it to `passline_tenant`.      |

More in [operations](./operations.md#when-something-goes-wrong).

## Don't

- Don't use a `DataSource`, an injected repository or a query builder from outside the transaction on a tenant-scoped table.
- Don't set `tenantId` when saving. Let the database fill it in.
- Don't catch the error of a failed query inside `transaction` and carry on: after a failed statement Postgres aborts the transaction, so later queries in it fail too.
- Don't keep the `manager` after the function returns. The transaction is over.
- Don't read `X-Tenant-Id` yourself. Use `TenantContext`.
