---
'@epita-adhd/nest-transport': minor
---

Added `AckInterceptor`. `rabbitMqOptions` turns off auto-ack, so a service must confirm each message itself: the interceptor acks it once the handler has finished, and rejects it without requeue (so it goes to the dead-letter queue) if the handler throws. Use it with `@UseInterceptors(AckInterceptor)` or as an `APP_INTERCEPTOR`. It ignores HTTP requests and other transports.
