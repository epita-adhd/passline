---
'@epita-adhd/nest-transport': minor
---

Added `EventsClientModule.register()`, which gives a service a client to publish events to the `passline.events` exchange. Inject it with `@Inject(EVENTS_CLIENT)`. Messages are sent as persistent so a broker restart doesn't lose them. Also exports `rabbitMqClientOptions()`, the settings behind it.
