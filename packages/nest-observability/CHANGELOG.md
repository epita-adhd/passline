# @epita-adhd/nest-observability

## 0.4.0

### Minor Changes

- db729b5: JSON logs that follow a user action through requests and events.

  - `contracts`: `CAUSATION_ID_KEY` and `USER_ID_KEY`.
  - `nest-observability`: `LoggingModule.forRoot({ service })` writes one JSON line per entry, request and event, with the correlation, causation, tenant and user IDs, and hides sensitive fields and email addresses. It needs `nestjs-pino`, `pino` and `pino-http`. `TypeOrmLogger` does the same for what TypeORM logs, and `exitOnStartupError` for a service that fails to start. The error filter no longer crashes on a failed event.
  - `nest-transport`: event handlers run with the correlation ID, causation ID and tenant of their event, and `EventPublisher` fills in `causationId`. `ApiRequestService` also sends the tenant. The nightly inbox clean-up has its own correlation ID.
  - `nest-transport` and `nest-tenancy` now ask for the version of `contracts` they need, instead of any version.

### Patch Changes

- Updated dependencies [db729b5]
  - @epita-adhd/contracts@0.5.0

## 0.3.2

### Patch Changes

- Updated dependencies [13950f6]
  - @epita-adhd/contracts@0.4.0

## 0.3.1

### Patch Changes

- Updated dependencies [c00455e]
  - @epita-adhd/contracts@0.3.0

## 0.3.0

### Minor Changes

- 9e867ad: Added correlation IDs and Problem Details error responses.

  - `contracts`: `CORRELATION_ID_HEADER`, `CORRELATION_ID_KEY`, `correlationIdSchema`, and the `CorrelationId` and `ProblemDetails` types.
  - `nest-observability`: `CorrelationModule` and `ErrorsModule`. Requires `nestjs-cls`.

- 9e867ad: Added health check

### Patch Changes

- Updated dependencies [9e867ad]
  - @epita-adhd/contracts@0.2.0

## 0.2.0

### Minor Changes

- 0923b99: Added health check

## 0.1.0

### Minor Changes

- 55b73d0: Initial release
