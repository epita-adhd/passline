---
'@epita-adhd/contracts': minor
'@epita-adhd/nest-observability': minor
'@epita-adhd/nest-transport': minor
'@epita-adhd/nest-tenancy': patch
---

JSON logs that follow a user action through requests and events.

- `contracts`: `CAUSATION_ID_KEY` and `USER_ID_KEY`.
- `nest-observability`: `LoggingModule.forRoot({ service })` writes one JSON line per entry, request and event, with the correlation, causation, tenant and user IDs, and hides sensitive fields and email addresses. It needs `nestjs-pino`, `pino` and `pino-http`. `TypeOrmLogger` does the same for what TypeORM logs, and `exitOnStartupError` for a service that fails to start. The error filter no longer crashes on a failed event.
- `nest-transport`: event handlers run with the correlation ID, causation ID and tenant of their event, and `EventPublisher` fills in `causationId`. `ApiRequestService` also sends the tenant. The nightly inbox clean-up has its own correlation ID.
- `nest-transport` and `nest-tenancy` now ask for the version of `contracts` they need, instead of any version.
