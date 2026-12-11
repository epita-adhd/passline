---
'@epita-adhd/nest-transport': minor
---

Added `rabbitMqOptions(queue)`, the shared RabbitMQ settings for a service. It connects the service's queue to the `passline.events` topic exchange, bound to every event the service handles. A message whose handler fails is moved to a dead-letter queue, which `setupDeadLetterQueue(queue)` creates. Requires `@nestjs/microservices`, `amqplib` and `amqp-connection-manager`.
