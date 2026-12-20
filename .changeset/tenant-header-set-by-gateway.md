---
'@epita-adhd/nest-tenancy': patch
---

Update the `TenantContextMiddleware` comment: the gateway sets `X-Tenant-Id` after checking the caller's membership and the tenant's status (ADR 0003), instead of an auth guard in each service. No change in behavior.
