---
'@epita-adhd/contracts': minor
'@epita-adhd/nest-observability': minor
---

Added correlation IDs and Problem Details error responses.

- `contracts`: `CORRELATION_ID_HEADER`, `CORRELATION_ID_KEY`, `correlationIdSchema`, and the `CorrelationId` and `ProblemDetails` types.
- `nest-observability`: `CorrelationModule` and `ErrorsModule`. Requires `nestjs-cls`.
