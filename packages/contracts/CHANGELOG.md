# @epita-adhd/contracts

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
