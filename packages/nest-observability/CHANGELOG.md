# @epita-adhd/nest-observability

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
