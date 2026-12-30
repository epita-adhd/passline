# ADR-0003: Resolve who is acting, and in which tenant, once at the gateway

- **Status:** Accepted
- **Date:** 2026-12-20
- **Deciders:** Ali ElRogbany
- **Amended:** 2026-12-30. Each service that caches has its own Redis, and the gateway asks identity for statuses instead of keeping a Redis map (item 3).

## Context

[ADR 0002](./0002-shared-schema-with-row-level-security-for-multi-tenancy.md) isolates tenants in the database, and says a user's memberships go in the access token. It leaves open how a request says which tenant it acts in, who checks that, and how a tenant's status (`active`, `frozen`, `disabled`) takes effect.

The rest of the design puts some constraints on the answer:

- **A user belongs to several tenants.** A list of memberships in the token can say whether a user may act in tenant T, but it cannot say which tenant a request is for.
- **Many callers have no tenant.** Attendees browse events and hold tickets across all tenants. Admins manage users and tenants, which live in identity.
- **A freeze must take effect at once.** Memberships in a token are stale until it expires, so a tenant's status cannot be in the token.
- **The gateway is the only public entry point** (nginx, then two gateway replicas), and services are not reachable except through it.
- **The PWA is offline-capable.** Door staff queue scans, and a user can have two tenants open in two tabs.

## Decision

**The caller names the tenant in `X-Tenant-Id`. The token's memberships authorize it. The gateway checks both, once.**

1. **The gateway resolves the request.** It checks the JWT, then the header, the user's status and the tenant's status. It removes any identity headers the client sent and sets its own from what it verified: user id, platform role, and the tenant id and tenant role when a tenant is named. The tenant keeps the name `X-Tenant-Id`. The headers are `X-User-Id`, `X-Platform-Role`, `X-Tenant-Id` and `X-Tenant-Role`, with the last two only when a tenant is named. The guard and the interceptor that do this are `AccessGuard` and `IdentityHeadersInterceptor` of `nest-auth`, registered in the gateway's root module. The guard also enforces what a route asks for, `@RequireAnyRole` and `@RequireAllPermissions` (both, when it has both), through `permissionsFor`, so a `frozen` tenant limits its members to what that function allows and a `disabled` one takes their tenant role away. A private route that asks for nothing is refused, unless it is marked `@AnyAuthenticatedUser()`. Services trust these headers and read the tenant through `TenantContext`. Calls between services forward them through `ApiRequestService`. Events carry `tenantId` (and `userId` when needed) in the payload, and consumers use `TenantContext.run`.
2. **Permissions and tenant are separate.** A user always has the permissions of their platform role. The tenant role's permissions are added only when the named tenant matches a membership. A header naming a tenant the user has no membership in is refused with 403. A request with no header acts for no tenant.
3. **A tenant's status is not in the token.** Identity owns it and answers for it. The gateway asks identity's internal `GET /statuses` for the user and the tenant the request names, on every request, and keeps no copy. Identity reads its own cache first (its own Redis, one key per user or tenant ID, 60 seconds). On a miss, a cache failure, or a cache read slower than 500 ms, it answers from its database and refreshes the cache after answering, without making the answer wait. If identity cannot answer, the request fails with 503. The services that check a tenant's status ask identity the same way.
4. **What a status does.** `permissionsFor(platformRole, tenantRole, status)` in `contracts` limits only what the tenant role grants: `frozen` allows every `:view` and `check_in:create`, `disabled` allows nothing. Hiding a non-active tenant's events and refusing new bookings for them is an explicit check in catalog and booking, asking the same lookup. Status applies to user requests. Event consumers and jobs keep running for non-active tenants.
5. **Admin creates tenants.** An admin creates a tenant and its first organizer in one transaction, in identity, and freezes, disables and reactivates it. Admin works on identity tables, which have no tenant policy, so admin needs no tenant scope. The organizer then manages venues, events and door staff.
6. **Attendees do not use `TenantDatabase`.** Reads that cross tenants (browsing events, a user's own bookings and tickets) use plain repositories in providers dedicated to it, with explicit filters on `published`, an active tenant and `user_id`, and tests for each. An attendee action on a single tenant's data (book, cancel, pay) finds the tenant on the row it targets, then runs `TenantContext.run(tenantId, ...)` with `TenantDatabase.transaction`. The tenant never comes from the request.

## Options considered

### How the request names its tenant

|                                 | Header, memberships in the token (chosen) | One active tenant in the token                                  | Tenant derived from the resource                                |
| ------------------------------- | ----------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------- |
| Two tabs, two tenants           | Works: each request names its own         | A shared session breaks: switching in one tab changes the other | Works                                                           |
| Door staff scans queued offline | Each keeps its header                     | Each needs a token of its tenant, expired at replay             | Works                                                           |
| Spoofing                        | A claim until the gateway checks it       | Signed, nothing to check                                        | Not applicable                                                  |
| Token size                      | Grows with memberships                    | Constant                                                        | Constant                                                        |
| Needs                           | Nothing new in `nest-tenancy`             | A switch and refresh flow in identity                           | A lookup with no tenant set, which needs a superuser connection |

We keep the header because it is the only choice that works with two tabs and with offline scans, and it changes nothing in `nest-tenancy`. Its cost is that the token grows with the user's memberships. Memberships stay in the tens (an admin creates tenants, organizers invite door staff), so we put them all in the token and document about 100 as the limit (a map of tenant to role fits about 107 in an 8k header, measured in [ADR 0004](./0004-asymmetric-access-token-in-http-only-cookies.md)). A short access token lifetime bounds how long a removed membership keeps working.

### Where the tenant's status lives

We rejected a copy of the status in each service that needs it (fed by events from identity): two copies can disagree, and a lost event leaves a frozen tenant's events visible. We also rejected passing the list of non-active tenants into every transaction so a row-level security policy could hide their events: it makes `TenantDatabase` do more, and the list grows with the number of non-active tenants. The status is in one place, identity's `tenants` table, and identity's Redis is a cache of it.

### How attendees reach their data

We rejected a second database module for attendees that would set `app.user_id` and apply an owner policy. Filtering rows by `user_id` is ordinary code that has to be tested anyway, and a policy for it adds a second setting to every attendee transaction. Row-level security stays for one job: keeping members inside their tenant.

## Consequences

### What becomes easier

- The tenant, the permissions and the status are checked in one place. A service cannot forget the check.
- `TenantDatabase`, the migration template and the `passline_tenant` role do not change.
- A freeze takes effect within 60 seconds, and costs one call to identity per request, answered from its cache.
- Admin, attendee and member requests all go through the same resolution, with the same rules.

### What becomes harder

- **The gateway is the one place that must be right.** A service trusts the identity headers. Nothing but nginx and the gateway may be reachable from outside the Docker network, and the gateway must remove any identity headers the client sends.
- **An attendee query that forgets its filter leaks.** A plain repository connects as the superuser and ignores every policy. A forgotten `published`, tenant status or `user_id` filter shows draft events, a frozen tenant's events, or another attendee's tickets. Each query lives in a dedicated provider (a name such as `*PublicQueries`, so a review can find it), and its tests cover drafts, other users' rows and non-active tenants.
- **Status hiding is code, not a policy.** The database does not hide a frozen tenant's events. Catalog and booking must call the shared module.
- **A stale cache entry delays a freeze by up to 60 seconds.** The entry's expiry is the bound. Identity does not delete an entry when a status changes yet.
- **Identity is on the path of every request.** If its Redis is down, identity answers from its database, and if identity is down, the request fails with 503. We do not fail open. A cache in the gateway is the answer if measurements ever show that the call is too slow.
- **A membership change takes effect when the token expires.** The same applies to a removed role.

## Action items

- [x] Gateway: check the JWT, `X-Tenant-Id` and the statuses, remove client identity headers, set the verified ones, and return 403 for a tenant without a membership (`AccessGuard` and `IdentityHeadersInterceptor`).
- [x] Identity: `GET /statuses` (`statuses/` module), cache first with a database fallback, on identity's own Redis (`identity-redis` in compose).
- [x] `nest-auth`: `AccessModule` and `StatusClient`, the call to `GET /statuses`, so that any service that guards its routes can use it. The gateway imports the module.
- [x] `nest-auth`: the guard calls `StatusClient` and refuses a suspended user. A non-active tenant does not refuse the request by itself: it limits the tenant role through `permissionsFor`.
- [ ] Identity: delete the cached status when it changes.
- [ ] Identity: create a tenant with its first organizer in one transaction (admin only), and change a tenant's status. Add an `invited` user status if the organizer is invited by email.
- [ ] Catalog and booking: attendee reads in dedicated query providers, with tests. Booking refuses a booking for a non-active tenant, and runs attendee writes with `TenantContext.run`.
- [ ] `ApiRequestService`: forward the identity headers on calls between services.
- [x] `contracts`: `tenant:create` for admin, and the tenant status limit in `permissionsFor`.
