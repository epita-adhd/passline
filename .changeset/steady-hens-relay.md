---
'@epita-adhd/nest-transport': minor
---

Events are now published through a transactional outbox, built on `@nestjs/outbox`, and consumers drop the duplicates.

- `EventOutboxModule.register()` goes in the module of each service. It stores the outbox and inbox in the service's own Postgres database (schema `nest_outbox`, created on start), and a relay sends committed events to RabbitMQ, retrying when the broker does not confirm (20 attempts over about an hour, then the event moves to the outbox dead letters until someone requeues it). `OUTBOX_RELAY=off` turns the relay off in a process that only receives events.
- **Breaking:** `EventPublisher.publish(manager, input, schema?)` now takes the TypeORM `EntityManager` of the caller's transaction as its first argument and saves the event in it, instead of sending it at once. The event exists only if the transaction commits. `EventPublisher` is provided by `EventOutboxModule`, not by `EventsClientModule`.
- `EventInbox.process(manager, consumer, event, work)` runs `work` once per event and consumer, in the caller's transaction. A job prunes inbox records older than 30 days each night.

Requires `@nestjs/outbox`, `@nestjs/schedule` and `typeorm`.
