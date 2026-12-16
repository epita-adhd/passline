# Broker layout and operations

What `nest-transport` creates in RabbitMQ, what to look at when something goes wrong, and how to test code that publishes or receives.

## What exists in the broker

Everything is created by the services when they start, and is safe to create again. No manual setup.

| Name                         | Kind                    | Created by             | Purpose                                                                    |
| ---------------------------- | ----------------------- | ---------------------- | -------------------------------------------------------------------------- |
| `passline.events`            | topic exchange          | publisher and consumer | Every event goes here, routing key = event type (`order.created`)          |
| `<service>`                  | quorum queue            | `startEventConsumer`   | The service's inbox of events. Bound to the types its handlers listen for. |
| `<service>_dlx`              | fanout exchange         | `setupDeadLetterQueue` | Receives messages the service rejected                                     |
| `<service>_dlq`              | quorum queue            | `setupDeadLetterQueue` | **Failed messages of the service.** Look here first.                       |
| `passline.events.unroutable` | fanout exchange + queue | `setupUnroutableQueue` | Events no queue was bound for (alternate exchange of `passline.events`)    |

Queue settings (in `rabbitMqOptions`): durable, quorum type, manual ack, `x-dead-letter-strategy: at-least-once` (a rejected message is not lost while moving), `x-overflow: reject-publish`. Messages are published persistent. The exchange is declared with the same arguments by publishers and consumers, because RabbitMQ refuses to redeclare an exchange with different ones. Always get its options from `eventsExchangeOptions()`; never write them by hand.

The management UI is at <http://localhost:15672> (bound to `127.0.0.1`, login from `RABBITMQ_DEFAULT_USER` / `_PASSWORD` in `.env`). The broker port itself is not published outside the compose network.

## Where can an event be stuck?

An event passes through up to four places. Find where it is, then act.

```
service DB outbox ──relay──▶ passline.events ──▶ <service> queue ──handler──▶ done
        │                          │                    │
        ▼ 20 failed sends          ▼ no queue bound     ▼ handler threw
 outbox dead letters      passline.events.unroutable   <service>_dlq
```

### A published event never arrived

1. **Is it in the outbox?** Query the publisher's own database (`docker compose exec <db> psql ...`), schema `nest_outbox`. A row that stays there means the relay is not sending it: check the service logs (`docker compose logs -f <service>`) for relay errors, and that `OUTBOX_RELAY` is not `off` on every replica.
2. **Is it in the outbox dead letters?** After 20 failed attempts (about an hour) it moves there and waits. Fix the cause (usually the broker was unreachable), then requeue it with `OutboxDeadLetters` from `@nestjs/outbox`. Do it within **30 days**: inbox records are pruned after that, and a consumer that had already handled an earlier copy would handle it again.
3. **Is it in `passline.events.unroutable`?** The publish worked, but no queue was bound to that type: the consumer service had not started yet, or no service has a handler for it. Start the consumer, then replay the messages by hand (move them to `passline.events` with the original routing key) from the management UI (get the message and publish it again, or use "Move messages" if the shovel plugin is enabled).
4. **Is it in `<service>_dlq`?** It arrived and the handler threw. See next.

### A message is in `<service>_dlq`

1. Open the queue in the management UI and **Get messages** (without acking) to read the body. `x-death` headers say which queue it was rejected from and why. The service log has the exception, tagged with the correlation ID from the envelope.
2. Fix the bug and redeploy.
3. Replay: move the message back to `passline.events` (or straight to the service's queue) with its original routing key (`type`). Because the failed handler rolled back its inbox record, the replay is processed normally.

### Nothing is received, and the queue grows

The queue is bound by `@EventPattern` routing keys at start-up. Check, in the management UI (Queues → `<service>` → Bindings), that your event type is listed. If it is not, the handler is not in a controller, or the service did not restart.

## Logging and tracing

- Services log one JSON line per entry, with the `correlationId`, `causationId`, `tenantId` and `userId` of the request or event being handled.
- `EventPublisher` logs `saved <type> (<eventId>)` when an event is saved.
- Each handled event ends with an `event completed` or `event errored` line, with its type (`event`), `handler` and `durationMs`. Its `causationId` is the `eventId` of that event. A failed event also has a second error line, written by Nest.
- Every envelope carries `correlationId` (same for everything one user action triggers) and `causationId` (the event that directly led to this one). Both are filled in automatically, also when a handler publishes. Search the logs of all services for the correlation ID to follow a flow.

## Testing

The package's own tests use these techniques; copy them.

**Unit-test a handler** without a broker: call the controller method with a fake `EventInbox` (`process: (m, c, e, work) => work()`) and a fake `manager`.

**Test publishing without a database or broker**, as in `event-outbox.test.ts`: import `EventOutboxModule.register()` with `ClsModule.forRoot({ global: true })`, then override the infrastructure:

```ts
process.env.OUTBOX_RELAY = 'off'; // no poll loop, you drive the relay

const moduleRef = await Test.createTestingModule({
  imports: [ClsModule.forRoot({ global: true }), EventOutboxModule.register()],
})
  .overrideProvider(PostgresOutboxStore)
  .useValue(new InMemoryOutboxStore())
  .overrideProvider(EVENTS_CLIENT)
  .useValue({ emit }) // records what would reach RabbitMQ
  .compile();
```

Then `publisher.publish(manager, {...})` inside a store transaction, trigger the relay, and assert on `emit`. A rolled-back transaction must produce no `emit`.

Run the package's tests with `npm test -w @epita-adhd/nest-transport`. They need no broker.

**End to end**: `docker compose up --build`, trigger the action through nginx (`localhost`), and watch `docker compose logs -f <publisher> <consumer>` and the management UI.

## Known gaps (from the ADR)

- No maximum queue length yet, so `reject-publish` does nothing yet.
- No retry policy for a failing handler: it goes straight to the dead-letter queue.
- Prometheus is not yet configured to scrape RabbitMQ (port 15692).
- No replay of past events: an acked message is gone.

## Source map

| Concern                         | File (under `packages/nest-transport/src/rabbitmq/`)   |
| ------------------------------- | ------------------------------------------------------ |
| Connection, exchange names      | `broker.ts`                                            |
| Outbox wiring                   | `outbox/event-outbox.module.ts`                        |
| Publisher                       | `publisher/event-publisher/event-publisher.service.ts` |
| Relay's RabbitMQ client         | `publisher/events-client/`                             |
| Consumer startup                | `consumer/start-event-consumer.ts`                     |
| Queue options                   | `consumer/consumer.options.ts`                         |
| Dead-letter / unroutable queues | `consumer/dead-letter-queue.ts`                        |
| Ack / nack                      | `consumer/ack-interceptor/ack.interceptor.ts`          |
| Inbox, nightly prune            | `consumer/event-inbox/`, `consumer/inbox-prune/`       |
| Event names, envelope           | `packages/contracts/src/events/`                       |
