---
'@epita-adhd/nest-transport': minor
---

Added `EventPublisher`, the standard way to publish an event. `publish({ type, producer, payload })` builds the envelope (event ID, date, correlation ID of the current request), validates it with `eventEnvelopeSchema`, then sends it with the event type as routing key. Nothing is sent if it is invalid. Pass a zod schema as second argument to validate the payload too. Add `EventPublisher` to the providers of a module that imports `EventsClientModule.register()`. `zod` is now a peer dependency.
