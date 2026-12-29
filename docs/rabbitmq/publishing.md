# Publishing events

Use `EventPublisher` (from `@epita-adhd/nest-transport`). It is provided by `EventsModule`, which the module of your service imports (see [Setting up a service](./README.md#setting-up-a-service)), so just inject it.

## Add a new event

1. Add its name to `EVENT_TYPES` in `packages/contracts/src/events/event-types.ts`, under the service that publishes it. Names are `noun.past_tense_verb` (`order.confirmed`).
2. Define the payload's zod schema and TypeScript type. Put it in `packages/contracts` if another service reads it, so both sides share one definition.
3. Publish it (below).
4. Add a changeset: `packages/*` changes need one (`npx changeset`).

## Publish

```ts
import { EVENT_TYPES } from '@epita-adhd/contracts';
import { EventPublisher } from '@epita-adhd/nest-transport';
import { z } from 'zod';

@Injectable()
export class OrdersService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly events: EventPublisher
  ) {}

  async create(input: CreateOrder) {
    return this.dataSource.transaction(async (manager) => {
      const order = await manager.save(OrderEntity, input);

      await this.events.publish(
        manager,
        {
          type: EVENT_TYPES.ORDER_CREATED,
          producer: 'booking',
          payload: { orderId: order.id },
        },
        orderCreatedPayload // optional: also validates the payload
      );

      return order;
    });
  }
}
```

What `publish` does:

1. Builds the envelope: a fresh `eventId`, `occurredAt` (now), `version` (1), your `type`, `producer` and `payload`, the correlation ID and the causation ID.
2. Validates it with `eventEnvelopeSchema`. An invalid envelope throws a `ZodError` and **saves nothing**. Pass a payload schema as the third argument to validate the payload as well; without it, the payload is accepted as is.
3. Inserts it into the outbox table, using your `manager`, so it is part of your transaction.
4. Returns the envelope.

It does **not** talk to RabbitMQ. If your transaction rolls back, the event never existed. If it commits, the relay will send it, normally within a moment.

### Input fields

| Field           | Required | Meaning                                                                                      |
| --------------- | -------- | -------------------------------------------------------------------------------------------- |
| `type`          | yes      | An `EVENT_TYPES` value. It is also the RabbitMQ routing key.                                 |
| `producer`      | yes      | The publishing service (`'booking'`, …). Must be an `EventProducer`.                         |
| `payload`       | yes      | The event's data. Keep it to what consumers need, with IDs rather than whole entities.       |
| `version`       | no       | Payload shape version, default `1`. Raise it on a breaking change to the payload.            |
| `causationId`   | no       | `eventId` of the event you are reacting to. Leave out when a user request caused this event. |
| `correlationId` | no       | Defaults to the current request's. Set it when there is no request (see below).              |

## Publishing from an event handler

An event handler runs outside an HTTP request, and the correlation ID is only put in context by the HTTP middleware. So if you publish from a handler without setting it, `publish` creates a new, unrelated correlation ID and the trace is broken. Pass both explicitly:

```ts
@EventPattern(EVENT_TYPES.PAYMENT_SUCCEEDED)
async onPaymentSucceeded(@Payload() event: EventEnvelope<PaymentSucceeded>) {
  await this.dataSource.transaction((manager) =>
    this.inbox.process(manager, 'booking.payment-succeeded', event, async () => {
      await this.orders.confirm(manager, event.payload.orderId);
      await this.events.publish(manager, {
        type: EVENT_TYPES.ORDER_CONFIRMED,
        producer: 'booking',
        payload: { orderId: event.payload.orderId },
        correlationId: event.correlationId, // keep the trace
        causationId: event.eventId,         // "because of that event"
      });
    }),
  );
}
```

## Delivery guarantees and retries

- Events are sent **at least once**: a consumer may see one twice (see [Receiving events](./consuming.md)).
- The relay runs in every replica of the service and retries when the broker does not confirm: **20 attempts over about an hour**. After that the event moves to the **outbox dead letters** and waits for a manual requeue (`OutboxDeadLetters`, from `@nestjs/outbox`). It is not lost, but nothing happens until someone requeues it. See [operations](./operations.md#a-published-event-never-arrived).
- Order between different events is not guaranteed.
- Messages are persistent: they survive a broker restart.

## Turning the relay off

`OUTBOX_RELAY=off` stops a process from sending outbox events. Use it in a process that only receives. Events saved by that process then wait until a process with the relay on picks them up, so never turn it off on every replica of a service that publishes.

## Don't

- Don't inject `EVENTS_CLIENT` or use `ClientProxy.emit`. It skips the outbox.
- Don't call `publish` outside a transaction, or with a `manager` from a different transaction. The event must commit with your data.
- Don't forget the `await`: the event is only saved once the promise resolves, and it has to be before the commit.
- Don't put secrets or large blobs in a payload. Anything published can sit in queues and dead letters.
