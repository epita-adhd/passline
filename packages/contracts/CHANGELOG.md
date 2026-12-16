# @epita-adhd/contracts

## 0.5.0

### Minor Changes

- db729b5: JSON logs that follow a user action through requests and events.

  - `contracts`: `CAUSATION_ID_KEY` and `USER_ID_KEY`.
  - `nest-observability`: `LoggingModule.forRoot({ service })` writes one JSON line per entry, request and event, with the correlation, causation, tenant and user IDs, and hides sensitive fields and email addresses. It needs `nestjs-pino`, `pino` and `pino-http`. `TypeOrmLogger` does the same for what TypeORM logs, and `exitOnStartupError` for a service that fails to start. The error filter no longer crashes on a failed event.
  - `nest-transport`: event handlers run with the correlation ID, causation ID and tenant of their event, and `EventPublisher` fills in `causationId`. `ApiRequestService` also sends the tenant. The nightly inbox clean-up has its own correlation ID.
  - `nest-transport` and `nest-tenancy` now ask for the version of `contracts` they need, instead of any version.

## 0.4.0

### Minor Changes

- 13950f6: New package for multi-tenancy with a shared schema and Postgres row-level security (ADR 0002).

  - `contracts`: `TENANT_ID_HEADER`, `TENANT_ID_KEY`, `tenantIdSchema` and the `TenantId` type.
  - `nest-tenancy`: `TenantContextModule` and `TenantContext` (the tenant of a request from the `X-Tenant-Id` header, or of a job through `run`), `TenantDatabase.transaction()` (a transaction that only sees the active tenant's rows), and `TenantScopedEntity`. Tables are protected by plain SQL in each service's migration (template in `docs/multi-tenancy`). Requires `nestjs-cls` and `typeorm`.

## 0.3.0

### Minor Changes

- c00455e: Added the format shared by all events: the `EventEnvelope` type, `eventEnvelopeSchema`, `eventProducerSchema` and the `EventProducer` type. `EVENT_TYPES` and the `EventType` type list every event name.

## 0.2.0

### Minor Changes

- 9e867ad: Added correlation IDs and Problem Details error responses.

  - `contracts`: `CORRELATION_ID_HEADER`, `CORRELATION_ID_KEY`, `correlationIdSchema`, and the `CorrelationId` and `ProblemDetails` types.
  - `nest-observability`: `CorrelationModule` and `ErrorsModule`. Requires `nestjs-cls`.

## 0.1.0

### Minor Changes

- 55b73d0: Initial release
