# @epita-adhd/nest-transport

## 0.2.0

### Minor Changes

- c00455e: Added `startEventConsumer(app, service)`, the one call a service makes in `main.ts` to take part in events. It creates the service's dead-letter queue and the shared unroutable queue, connects the service's queue to the `passline.events` topic exchange (bound to every event the service handles), and acks every message once its handler has finished (see `AckInterceptor`). A message whose handler fails is moved to the service's dead-letter queue. Messages are published as persistent, so a broker restart doesn't lose them.

  An event published before any queue is bound for it goes to the `passline.events.unroutable` queue instead of being dropped. The exchange is declared with that alternate exchange, so a RabbitMQ that already has `passline.events` without it refuses the declaration: delete the exchange (or the broker volume in development) once.

  `rabbitMqOptions(service)`, `setupDeadLetterQueue(service)` and `setupUnroutableQueue()` are exported for the cases that need the pieces. Requires `@nestjs/microservices`, `amqplib` and `amqp-connection-manager`.

- c00455e: Added `AckInterceptor`. `rabbitMqOptions` turns off auto-ack, so each message must be confirmed: the interceptor acks it once the handler has finished, and rejects it without requeue (so it goes to the dead-letter queue) if the handler throws. `startEventConsumer` applies it to every handler. Using it on a handler as well is harmless, a message is settled only once. It ignores HTTP requests and other transports.
- c00455e: Events are published through a transactional outbox, built on `@nestjs/outbox`, and consumers drop the duplicates.

  - `EventOutboxModule.register()` goes in the module of each service. It stores the outbox and inbox in the service's own Postgres database (schema `nest_outbox`, created on start), and a relay sends committed events to RabbitMQ, retrying when the broker does not confirm (20 attempts over about an hour, then the event moves to the outbox dead letters until someone requeues it). `OUTBOX_RELAY=off` turns the relay off in a process that only receives events.
  - `EventInbox.process(manager, consumer, event, work)` runs `work` once per event and consumer, in the caller's transaction. A job prunes inbox records older than 30 days each night.

  Requires `@nestjs/outbox`, `@nestjs/schedule` and `typeorm`.

- c00455e: Added `EventPublisher`, the standard way to publish an event. `publish(manager, { type, producer, payload })` builds the envelope (event ID, date, correlation ID of the current request), validates it with `eventEnvelopeSchema`, and saves it in the outbox, in the TypeORM transaction that `manager` belongs to. The event exists only if that transaction commits, and an invalid envelope saves nothing. Pass a zod schema as the third argument to validate the payload too. `EventPublisher` is provided by `EventOutboxModule`. `zod` is now a peer dependency.

### Patch Changes

- Updated dependencies [c00455e]
  - @epita-adhd/contracts@0.3.0

## 0.1.0

### Minor Changes

- 9e867ad: New package for communication between services. Starts with `ApiRequestModule` and `ApiRequestService` for HTTP calls, which forward the correlation ID and time out after 3 seconds.

### Patch Changes

- Updated dependencies [9e867ad]
  - @epita-adhd/contracts@0.2.0
