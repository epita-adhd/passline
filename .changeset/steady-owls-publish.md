---
'@epita-adhd/nest-transport': minor
---

Added `EventPublisher`, the standard way to publish an event. `publish(manager, { type, producer, payload })` builds the envelope (event ID, date, correlation ID of the current request), validates it with `eventEnvelopeSchema`, and saves it in the outbox, in the TypeORM transaction that `manager` belongs to. The event exists only if that transaction commits, and an invalid envelope saves nothing. Pass a zod schema as the third argument to validate the payload too. `EventPublisher` is provided by `EventOutboxModule`. `zod` is now a peer dependency.
