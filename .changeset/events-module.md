---
'@epita-adhd/nest-transport': minor
---

Add `EventsModule`, the module a service imports to get `EventPublisher` and `EventInbox`. Import it in every module that injects one of them: they share one outbox. Calling `EventOutboxModule.register()` from two modules set the outbox up twice (two relays) and made the service fail to start on the duplicate `event-inbox-prune` scheduled job, because Nest does not merge a dynamic module imported twice. `EventOutboxModule.register()` still works, for a service that imports it from one module only.
