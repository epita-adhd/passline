---
'@epita-adhd/contracts': minor
---

Admin creates tenants, and a tenant's status limits what its members may do (ADR 0003).

- Add the `tenant:create` permission, granted to `admin` only. An admin creates a tenant together with its first organizer.
- `permissionsFor(platformRole, tenantRole?, tenantStatus?)` takes the status of the tenant. It limits only what the tenant role grants: a `frozen` tenant allows every `:view` and `check_in:create` (so tickets already sold can still be scanned), a `disabled` tenant allows nothing. The platform role is never limited. `tenantStatus` defaults to `active`, so existing calls behave as before.
