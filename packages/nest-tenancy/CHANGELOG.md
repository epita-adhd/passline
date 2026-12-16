# @epita-adhd/nest-tenancy

## 0.1.0

### Minor Changes

- 13950f6: New package for multi-tenancy with a shared schema and Postgres row-level security (ADR 0002).

  - `contracts`: `TENANT_ID_HEADER`, `TENANT_ID_KEY`, `tenantIdSchema` and the `TenantId` type.
  - `nest-tenancy`: `TenantContextModule` and `TenantContext` (the tenant of a request from the `X-Tenant-Id` header, or of a job through `run`), `TenantDatabase.transaction()` (a transaction that only sees the active tenant's rows), and `TenantScopedEntity`. Tables are protected by plain SQL in each service's migration (template in `docs/multi-tenancy`). Requires `nestjs-cls` and `typeorm`.

### Patch Changes

- Updated dependencies [13950f6]
  - @epita-adhd/contracts@0.4.0
