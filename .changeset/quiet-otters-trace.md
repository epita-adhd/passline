---
'@epita-adhd/contracts': minor
'@epita-adhd/nest-observability': minor
---

Added correlation IDs, Problem Details error responses and an API request service for calls between services.

- `contracts`: `CORRELATION_ID_HEADER` and the `ProblemDetails` type.
- `nest-observability`: `CorrelationModule`, `ErrorsModule` and `ApiRequestModule`. Requires `nestjs-cls`.
