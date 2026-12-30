# Who the tenant is

Who is acting, which tenant the request is for, and whether that tenant may be used. The decision is in [ADR 0003](../adr/0003-resolve-tenant-and-status-at-the-gateway.md). Terms are in [GLOSSARY.md](../../GLOSSARY.md).

> The token the gateway checks is signed by identity and travels in an HttpOnly cookie ([ADR 0004](../adr/0004-asymmetric-access-token-in-http-only-cookies.md)). The gateway verifies it today and authenticates every route but the public ones.

> **Status:** the gateway resolution is built (`AccessGuard` and `IdentityHeadersInterceptor` of `nest-auth`, with identity's `GET /statuses`). The services do not read the identity headers yet, and `ApiRequestService` does not forward them yet. Until they do, `TenantContextMiddleware` only checks that `X-Tenant-Id` is a UUID, so inside a service the header is still a claim. `permissionsFor` with a tenant status is built (`@epita-adhd/contracts`).

## What a service can rely on

The gateway checks the token and the header once. A service reads the result and never the token:

| Caller                                            | Header sent      | What the service gets                                                       |
| ------------------------------------------------- | ---------------- | --------------------------------------------------------------------------- |
| Organizer or door staff acting in tenant T        | `X-Tenant-Id: T` | tenant T, their tenant role, and the permissions of both their roles        |
| Attendee, or a member buying tickets elsewhere    | none             | no tenant, and the permissions of their platform role                       |
| Admin                                             | none             | no tenant, the admin permissions: users, memberships and tenants (identity) |
| Anyone naming a tenant they have no membership in | `X-Tenant-Id: T` | `403`, before any handler runs                                              |

The gateway removes any identity headers a client sends and sets its own. Services are only reachable through it. Services read the tenant with `TenantContext`, and call each other with `ApiRequestService`, which forwards the same headers.

Permissions come from `permissionsFor(platformRole, tenantRole, tenantStatus)`. A member of a tenant always keeps their platform role: an organizer can still buy tickets for other tenants' events.

## Tenant status

An admin sets a tenant to `active`, `frozen` or `disabled`. The status lives in identity's `tenants` table. Everything else asks identity for it (`GET /statuses`, for a user and the tenant a request names). Identity answers from its own cache, one key per ID for 60 seconds, and falls back to its database.

| Status     | Its members                                                       | Attendees                                                                                     |
| ---------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `active`   | everything their role allows                                      | everything                                                                                    |
| `frozen`   | every `:view`, and `check_in:create`; the rest is refused (`403`) | its events leave the listing, new bookings are refused, tickets already sold stay valid       |
| `disabled` | nothing as a member (they keep their platform role)               | its events are hidden, new bookings are refused, tickets already sold stay with their holders |

The member side is applied by the gateway, through `permissionsFor`. The attendee side is **explicit code**: the database does not hide a frozen tenant's events. Catalog filters its public listing and booking refuses a new booking by asking identity for the status. Event consumers and jobs are not affected: releasing an expired hold or refunding a cancelled event keeps working for a frozen tenant.

If identity cannot answer, the request fails with `503`. It never falls back to "active".

Redis is a cache, so it is not a startup dependency: no service waits for it in `docker-compose.yml`. Each service that caches has its own Redis (`identity-redis`). What this asks of the code:

- **Identity's reads.** The Redis client must not crash the app when it cannot connect (`nest-cache`), and a read that has no answer after 500 ms counts as a miss. A miss, a failed read and a slow read all fall back to the database.
- **Identity's writes.** The answer never waits for the cache write, and a failed write is logged and ignored. A status change commits to the database first. The 60 second expiry brings the cache back in line; deleting the entry on a change is not built yet.

## Attendees and requests with no tenant

An attendee acts across the whole platform, so their requests do not use `TenantDatabase`. There are two cases.

**Reads that cross tenants** (browsing events, my bookings, my tickets): use a plain repository, in a provider dedicated to attendee queries (for example `EventsPublicQueries`), so a review can tell it from a mistake. A plain repository runs as the superuser and ignores every policy, so the query must filter explicitly:

- `status = 'published'` on events, and a tenant that is active (from the status module).
- `user_id = <the caller>` on anything that belongs to a person.

Each of these providers needs tests for: a draft event, another user's row, and a non-active tenant's event.

**An action on one tenant's data** (book, cancel, pay): read the row to find its tenant, then run as that tenant. The tenant id comes from the row, never from the request:

```ts
// plain repository: a cross-tenant read, with explicit filters
const event = await this.publicQueries.findBookable(dto.eventId); // published, tenant active

return this.tenantContext.run(event.tenantId, () =>
  this.tenantDatabase.transaction(async (manager) => {
    const booking = await manager.save(BookingEntity, { userId, eventId: event.id });
    await this.events.publish(manager, {/* ... */});
    return booking;
  })
);
```

`tenantId` is filled by the database and checked by the policy. Inside, queries on the caller's own rows still filter on `user_id`: the transaction only separates tenants, so another attendee's booking in the same tenant is visible to it.

An organizer reads the bookings of their events through the normal tenant transaction: a booking has the tenant's `tenant_id`.
