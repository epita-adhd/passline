# Multi-tenancy (`@epita-adhd/nest-tenancy`)

How services keep the data of one organization (a **tenant**) away from another's. The decision to use one shared schema with row-level security is in [ADR 0002](../adr/0002-shared-schema-with-row-level-security-for-multi-tenancy.md). This folder explains how to use what the package gives you.

| Page                                          | Read it when you want to…                                                          |
| --------------------------------------------- | ---------------------------------------------------------------------------------- |
| This page                                     | understand the pieces, or set up a new service                                     |
| [Tenant-scoped tables](./migrations.md)       | add a table that belongs to a tenant (the migration and the entity)                |
| [Querying as a tenant](./querying.md)         | read and write those tables, from a request, an event handler or a job             |
| [Who the tenant is](./resolution.md)          | know who checks `X-Tenant-Id`, what a tenant status does, how attendees reach data |
| [What exists and operations](./operations.md) | know what is in the database, fix an error, test your code                         |

## The idea in one minute

```
 request                          service                                   Postgres (the service's own database)
┌────────────────────┐          ┌──────────────────────────────┐          ┌────────────────────────────────────┐
│ X-Tenant-Id: <uuid>│          │ TenantContextMiddleware      │          │ BEGIN                              │
│                    ├─────────▶│  └─ checks it is a UUID,     │          │  SET LOCAL ROLE passline_tenant    │
└────────────────────┘          │     stores it for the request│          │  set_config('app.tenant_id', <id>) │
                                │                              │          │  ... your queries ...              │
                                │ TenantDatabase.transaction() ├─────────▶│    each table's policy keeps only  │
                                │  └─ your code gets a manager │          │    rows where tenant_id = <id>     │
                                └──────────────────────────────┘          │ COMMIT  (role and tenant vanish)   │
                                                                          └────────────────────────────────────┘
```

- **One schema for all tenants.** A tenant-scoped table has a `tenant_id uuid` column. There is no schema or database per tenant.
- **The database does the filtering.** A row-level security policy on the table only lets through rows of the tenant set for the transaction. A query that forgets its `WHERE` still cannot see another tenant's rows, and an insert for another tenant is refused.
- **The tenant is set per transaction**, not per connection, so a pooled connection never carries a tenant over to the next request.
- **`TenantDatabase` is the only door.** Code outside it connects as the database superuser, which ignores row-level security.
- **Attendees have no tenant.** A request without `X-Tenant-Id` is allowed and does not use `TenantDatabase`. It reads across tenants with plain repositories and explicit filters, and acts on one tenant's data by running as that row's tenant. See [Who the tenant is](./resolution.md).

## The pieces

| Export                                  | What it is                                                                        | You touch it…                               |
| --------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------- |
| `TenantContextModule`                   | Reads `X-Tenant-Id` on every route and stores the tenant for the request          | once per service, in the root module        |
| `TenantContext`                         | `get()`, `require()` and `run()`: the tenant of the current request, event or job | when you need the tenant id itself          |
| `TenantDatabaseModule`                  | Provides `TenantDatabase` (and imports `TenantContextModule`)                     | once per service, in the root module        |
| `TenantDatabase`                        | `transaction(manager => ...)`: a transaction limited to the active tenant         | every time you touch a tenant-scoped table  |
| `TenantScopedEntity`                    | Base class that adds the `tenant_id` column to an entity                          | once per tenant-scoped entity               |
| `infra/postgres/create-tenant-role.sql` | Creates the role tenant transactions run as; mounted by Docker Compose            | never (already wired into every service DB) |

The header name and the tenant id schema (`TENANT_ID_HEADER`, `TENANT_ID_KEY`, `tenantIdSchema`, `TenantId`) live in `@epita-adhd/contracts`, so the frontend and the services share them.

## Setting up a service

Nothing uses the package yet. Use this as a checklist for the first service that needs it.

**1. Add the dependency.** In `backend/package.json` add `"@epita-adhd/nest-tenancy": "*"`, and add `-w @epita-adhd/nest-tenancy` to the package build list in `backend/Dockerfile` (it only builds the packages the backend depends on).

**2. Import the modules** in the service's root module. `CorrelationModule` comes first: it provides the request context the tenant is stored in. `TenantDatabaseModule` needs `TypeOrmModule.forRoot(...)`:

```ts
@Module({
  imports: [
    CorrelationModule,
    ErrorsModule,
    TypeOrmModule.forRoot({/* ... */}),
    TenantDatabaseModule, // includes TenantContextModule
    EventOutboxModule.register(),
  ],
})
export class CatalogModule {}
```

A service that only needs to read the tenant (no tenant-scoped tables) can import `TenantContextModule` alone. Import them once.

**3. Make sure its database has the role.** The service's `*-db` container in `docker-compose.yml` needs the `configs` entry that mounts the role script. All six domain databases already have it:

```yaml
catalog-db:
  image: postgres:13.2-alpine
  configs:
    - source: create-tenant-role
      target: /docker-entrypoint-initdb.d/create-tenant-role.sql
```

The script only runs when the database starts with an empty data directory. On an existing database run `docker compose down -v` once (this drops its data).

**4. Add a tenant-scoped table** with the template in [Tenant-scoped tables](./migrations.md), and register its migration in the service's `src/migrations/index.ts` as usual.

**5. Add the peer dependencies.** `nest-tenancy` declares `@nestjs/common`, `@nestjs/core`, `nestjs-cls`, `reflect-metadata`, `rxjs` and `typeorm` as peers. They are hoisted by the root `npm ci`.

## Quick reference

Table (in a migration, see [the full template](./migrations.md)):

```sql
tenant_id uuid NOT NULL DEFAULT NULLIF(current_setting('app.tenant_id', true), '')::uuid
-- ... then: grant, index, ENABLE + FORCE row level security, and the policy
```

Entity:

```ts
@Entity('events')
export class EventEntity extends TenantScopedEntity {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column() title!: string;
}
```

Use (in a service):

```ts
return this.tenantDatabase.transaction(async (manager) => {
  const event = await manager.save(EventEntity, { title: dto.title }); // tenantId filled by the database
  await this.events.publish(manager, {/* ... */}); // same transaction as the data
  return event;
});
```

Details, and the traps, are in the pages that follow.

## Rules that are easy to break

1. **Reach tenant-scoped tables only through `TenantDatabase.transaction`.** A plain `DataSource`, an injected repository or a query builder outside it runs as the superuser and sees every tenant.
2. **Use the `manager` you are given**, for repositories (`manager.getRepository(X)`) and for `EventPublisher.publish`. A repository injected with `@InjectRepository` is not tenant-scoped.
3. **Leave `tenantId` unset when saving.** The database fills it in. Setting a different one is rejected.
4. **Use `uuid` primary keys** on tenant-scoped tables. The tenant role is granted the table, not its sequences.
5. **Put `tenant_id` first in unique constraints and indexes** (`UNIQUE (tenant_id, slug)`), so two tenants can use the same value.
6. **Migrations are plain SQL.** Never create the role or call package code from a migration.
7. **`X-Tenant-Id` is only a claim until the gateway has checked it.** The gateway refuses a tenant the caller has no membership in, and sets the header itself ([ADR 0003](../adr/0003-resolve-tenant-and-status-at-the-gateway.md)). That is not built yet, so today do not trust it for anything beyond isolation.
8. **A plain repository on a tenant-scoped table is only for attendee queries**, in a dedicated provider, with explicit filters and tests. Anywhere else it is a leak.
