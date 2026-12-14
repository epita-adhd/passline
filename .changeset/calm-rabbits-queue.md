---
'@epita-adhd/nest-transport': minor
---

Added `startEventConsumer(app, service)`, the one call a service makes in `main.ts` to take part in events. It creates the service's dead-letter queue and the shared unroutable queue, connects the service's queue to the `passline.events` topic exchange (bound to every event the service handles), and acks every message once its handler has finished (see `AckInterceptor`). A message whose handler fails is moved to the service's dead-letter queue. Messages are published as persistent, so a broker restart doesn't lose them.

An event published before any queue is bound for it goes to the `passline.events.unroutable` queue instead of being dropped. The exchange is declared with that alternate exchange, so a RabbitMQ that already has `passline.events` without it refuses the declaration: delete the exchange (or the broker volume in development) once.

`rabbitMqOptions(service)`, `setupDeadLetterQueue(service)` and `setupUnroutableQueue()` are exported for the cases that need the pieces. Requires `@nestjs/microservices`, `amqplib` and `amqp-connection-manager`.
