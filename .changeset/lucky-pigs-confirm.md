---
'@epita-adhd/nest-transport': minor
---

Added `AckInterceptor`. `rabbitMqOptions` turns off auto-ack, so each message must be confirmed: the interceptor acks it once the handler has finished, and rejects it without requeue (so it goes to the dead-letter queue) if the handler throws. `startEventConsumer` applies it to every handler. Using it on a handler as well is harmless, a message is settled only once. It ignores HTTP requests and other transports.
