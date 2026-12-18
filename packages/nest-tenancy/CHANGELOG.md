# @epita-adhd/nest-tenancy

## 0.1.1

### Patch Changes

- db729b5: JSON logs that follow a user action through requests and events.

  - `contracts`: `CAUSATION_ID_KEY` and `USER_ID_KEY`.
  - `nest-observability`: `LoggingModule.forRoot({ service })` writes one JSON line per entry, request and event, with the correlation, causation, tenant and user IDs, and hides sensitive fields and email addresses. It needs `nestjs-pino`, `pino` and `pino-http`. `TypeOrmLogger` does the same for what TypeORM logs, and `exitOnStartupError` for a service that fails to start. The error filter no longer crashes on a failed event.
  - `nest-transport`: event handlers run with the correlation ID, causation ID and tenant of their event, and `EventPublisher` fills in `causationId`. `ApiRequestService` also sends the tenant. The nightly inbox clean-up has its own correlation ID.
  - `nest-transport` and `nest-tenancy` now ask for the version of `contracts` they need, instead of any version.

- Updated dependencies [db729b5]
  - @epita-adhd/contracts@0.5.0

## 0.1.0

### Minor Changes

- 13950f6: New package for multi-tenancy with a shared schema and Postgres row-level security (ADR 0002).

  - `contracts`: `TENANT_ID_HEADER`, `TENANT_ID_KEY`, `tenantIdSchema` and the `TenantId` type.
  - `nest-tenancy`: `TenantContextModule` and `TenantContext` (the tenant of a request from the `X-Tenant-Id` header, or of a job through `run`), `TenantDatabase.transaction()` (a transaction that only sees the active tenant's rows), and `TenantScopedEntity`. Tables are protected by plain SQL in each service's migration (template in `docs/multi-tenancy`). Requires `nestjs-cls` and `typeorm`.

### Patch Changes

- Updated dependencies [13950f6]
  - @epita-adhd/contracts@0.4.0
