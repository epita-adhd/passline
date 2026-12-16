# Receiving events

A service receives events with a normal Nest `@EventPattern` handler. `startEventConsumer` (already in each service's `main.ts`) does the rest: queue, binding, acknowledgements and dead-lettering.

## Write a handler

```ts
import { EVENT_TYPES, type EventEnvelope } from '@epita-adhd/contracts';
import { EventInbox } from '@epita-adhd/nest-transport';
import { Controller } from '@nestjs/common';
import { EventPattern, Payload } from '@nestjs/microservices';

@Controller()
export class TicketingEventsController {
  constructor(
    private readonly dataSource: DataSource,
    private readonly inbox: EventInbox,
    private readonly tickets: TicketsService
  ) {}

  @EventPattern(EVENT_TYPES.ORDER_CONFIRMED)
  async onOrderConfirmed(@Payload() event: EventEnvelope<OrderConfirmed>) {
    await this.dataSource.transaction((manager) =>
      this.inbox.process(manager, 'ticketing.order-confirmed', event, () =>
        this.tickets.issue(manager, event.payload)
      )
    );
  }
}
```

Checklist:

- The handler lives in a **controller** (an `@EventPattern` on a plain provider is not picked up).
- Use `EVENT_TYPES.X` as the pattern. The service's queue is bound to that routing key when the service starts, so **adding a handler needs no change on the broker**.
- `@Payload()` is the whole **envelope** (`eventId`, `type`, `correlationId`, `payload`, …), not just the payload. Your data is in `event.payload`.
- `EventInbox` is provided by `EventOutboxModule.register()`: inject it.
- No `@Ctx()`, ack or nack code. Never ack by hand.

The handler runs with the IDs of its event: the correlation ID, the `eventId` (as causation ID) and the tenant, if the payload has a `tenantId`. `Logger`, `EventPublisher` and `TenantDatabase` use them without any extra code.

## What happens to the message

| Outcome of your handler                   | What the package does                                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Returns (or resolves) normally            | **Acks** the message. It leaves the queue.                                                        |
| Throws or rejects                         | **Rejects without requeue.** The message goes to the service's dead-letter queue `<service>_dlq`. |
| Event already processed (inbox duplicate) | `process` returns `{ duplicate: true }`, your handler returns normally, the message is acked.     |

A message is acked after the handler finishes, so a crash mid-handler means RabbitMQ redelivers it. That is why the inbox is needed.

There is **no automatic retry** of a failed handler: it goes straight to the dead-letter queue (a retry policy is still an open item in the ADR). If a failure may be temporary, decide in the handler: let it throw (message parked in the DLQ for a manual replay), or retry yourself before throwing.

## `EventInbox.process`: exactly-once effect

```ts
this.inbox.process(manager, consumerName, event, work);
// → Promise<{ duplicate: true } | { duplicate: false, result }>
```

It records `(consumerName, event.eventId)` in the service's database and runs `work`, all in your transaction:

- First time: the record is inserted and `work` runs. Both commit together.
- Redelivery: the record exists, `work` is skipped.
- `work` throws: the transaction rolls back, **including the record**, so a replay from the dead-letter queue works.

Rules:

1. **Open a transaction and pass its `manager`**, and write your data through that same `manager` inside `work`. Writing through the `DataSource` or another connection breaks the atomicity: you could be marked as processed without having saved anything.
2. **One consumer name per handler**, in the form `<service>.<what-it-does>` (`ticketing.order-confirmed`). Two handlers sharing a name skip each other's events. If one event type triggers two independent reactions in the same service, give each its own name.
3. **Keep the name stable.** Renaming it makes every past event look new.
4. **Side effects outside the database** (sending an email, calling an API) are not covered by the transaction. Make them idempotent, or publish an event/outbox row and do the call from there.

Inbox records older than **30 days** are deleted every night at 03:00. A message replayed from the dead-letter queue after that may be handled again.

## Validating what you receive

Messages come from other services, so check them when the shape matters:

```ts
const schema = eventEnvelopeSchema(orderConfirmedPayload);

@EventPattern(EVENT_TYPES.ORDER_CONFIRMED)
async onOrderConfirmed(@Payload() message: unknown) {
  const event = schema.parse(message); // throws on a malformed message → dead-letter queue
  ...
}
```

## Several services, one event

Each service has its own queue bound to the exchange, so every service with a handler for `event.cancelled` gets its own copy. Replicas of one service compete for messages from the same queue, so each message is handled by one replica.

## Don't

- Don't ack or nack yourself. `AckInterceptor` is applied to all handlers by `startEventConsumer`, and a second ack makes RabbitMQ close the channel (the interceptor guards against double-settling, but only for its own calls).
- Don't swallow errors with a bare `try/catch`. If you catch an exception and return, the message is acked and the failure is lost. Rethrow it, or log and decide deliberately.
- Don't do long work in a handler. The message stays unacknowledged until it ends.
- Don't assume ordering between events, even from the same publisher. Make handlers tolerate an event arriving "too early" (for example by checking state, not by assuming the previous event was seen).
