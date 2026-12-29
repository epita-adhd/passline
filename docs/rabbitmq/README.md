# Events over RabbitMQ (`@epita-adhd/nest-transport`)

How services publish and receive domain events. The decision to use RabbitMQ is in [ADR 0001](../adr/0001-rabbitmq-for-domain-events.md). This folder explains how to use what the package gives you.

| Page                                            | Read it when you want to…                                           |
| ----------------------------------------------- | ------------------------------------------------------------------- |
| This page                                       | understand the pieces, or set up a new service                      |
| [Publishing events](./publishing.md)            | emit an event from a service                                        |
| [Receiving events](./consuming.md)              | react to an event from another service                              |
| [Broker layout and operations](./operations.md) | know what exists in RabbitMQ, debug a stuck message, test your code |

## The idea in one minute

```
 booking service                                                   ticketing service
┌───────────────────────────┐                                    ┌────────────────────────────┐
│ DB transaction            │                                    │ queue "ticketing"          │
│  ├─ write the order       │      ┌──────────────────────┐      │   │                        │
│  └─ EventPublisher.publish│      │ exchange             │      │   ▼                        │
│       → outbox table      │      │ passline.events      │      │ @EventPattern handler      │
│                           │      │ (topic)              │      │  └─ DB transaction         │
│ relay (after the commit) ─┼─────▶│  routing key =       ├─────▶│      └─ EventInbox.process │
│                           │      │  event type          │      │          └─ your work      │
└───────────────────────────┘      └──────────┬───────────┘      └────────────────────────────┘
                                              │ nobody bound
                                              ▼
                                   passline.events.unroutable
```

- **Publishing is a database write.** `EventPublisher.publish` saves the event in the outbox table, in the same transaction as your data. A background relay sends it to RabbitMQ after the commit. Either both your data and the event exist, or neither does.
- **Delivery is at least once**, so a handler can receive the same event twice. `EventInbox.process` makes the work run once.
- **A handler that throws sends the message to the service's dead-letter queue.** It is never silently lost, and never retried in a loop.

## The pieces

| Export                                                            | What it is                                                                             | You touch it…                                                          |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `EventsModule`                                                    | Wires the outbox, the relay, the publisher and the inbox into a service                | import it in each module that injects `EventPublisher` or `EventInbox` |
| `EventPublisher`                                                  | Saves an event in the outbox, inside your transaction                                  | whenever you emit                                                      |
| `startEventConsumer(app, '<service>')`                            | Creates the service's queues, connects it to the exchange, applies the ack interceptor | once per service, in `main.ts` (done)                                  |
| `EventInbox`                                                      | Skips an event this handler already processed                                          | in every handler                                                       |
| `AckInterceptor`                                                  | Acks a message after its handler, rejects it if the handler throws                     | never: `startEventConsumer` applies it                                 |
| `rabbitMqOptions`, `setupDeadLetterQueue`, `setupUnroutableQueue` | Building blocks used by `startEventConsumer`                                           | rarely (tests, tooling)                                                |

Event names, the envelope shape and the list of services live in `@epita-adhd/contracts` (`EVENT_TYPES`, `EventEnvelope`, `eventEnvelopeSchema`, `EventProducer`).

## Setting up a service

All six domain services (`identity`, `catalog`, `booking`, `payments`, `ticketing`, `notifications`) already follow this. Use it as a checklist for a new one.

**1. Import the module** in the service's root module. It needs `TypeOrmModule.forRoot(...)` and `CorrelationModule` in the service:

```ts
@Module({
  imports: [CorrelationModule, ErrorsModule, TypeOrmModule.forRoot({/* ... */}), EventsModule],
})
export class BookingModule {}
```

Import `EventsModule` in every module of the service that injects `EventPublisher` or `EventInbox` (the root module, `UsersModule`, ...): they all share one outbox. Never call `EventOutboxModule.register()` yourself in a service. Nest creates a plain module once but a dynamic module like `register()` each time it is imported, so two imports would set the outbox up twice, with two relays, and the service would fail to start on the duplicate `event-inbox-prune` scheduled job. The outbox tables are created by the package itself in the schema `nest_outbox` of the service's database when the service starts: you write no migration for them.

**2. Start the consumer** in `main.ts`, before `app.listen`:

```ts
const app = await NestFactory.create(BookingModule);
await startEventConsumer(app, 'booking'); // the service name, same as its EventProducer
await app.listen(process.env.PORT ?? 3000);
```

The queue name is the service name, so all replicas of a service share one queue and each message goes to one replica. A service that only publishes still calls `startEventConsumer`: it creates the queues so events sent to it are never dropped.

**3. Give it the environment variables.** In Docker Compose they come from the `x-rabbitmq-env` anchor, so a new service only needs `<<: *rabbitmq-env` and `depends_on: rabbitmq`:

| Variable                                | Meaning                                                        |
| --------------------------------------- | -------------------------------------------------------------- |
| `RABBITMQ_HOST`, `RABBITMQ_PORT` (5672) | Broker address                                                 |
| `RABBITMQ_USER`, `RABBITMQ_PASSWORD`    | Broker login (compose maps them from `RABBITMQ_DEFAULT_*`)     |
| `OUTBOX_RELAY=off`                      | Optional. Stops this process sending outbox events (see below) |

**4. Add the peer dependencies.** `nest-transport` declares `@nestjs/microservices`, `@nestjs/outbox`, `@nestjs/schedule`, `amqplib`, `amqp-connection-manager`, `nestjs-cls`, `typeorm` and `zod` as peers. They are hoisted by the root `npm ci`; if you build a new package that uses it, add the ones you need.

If you add a service name, add it to `eventProducerSchema` in `packages/contracts/src/events/event-envelope.ts`: `startEventConsumer` and `EventPublisher` only accept names from that list.

## Quick reference

Publish (in a service):

```ts
await this.dataSource.transaction(async (manager) => {
  await manager.insert(OrderEntity, order);
  await this.events.publish(manager, {
    type: EVENT_TYPES.ORDER_CREATED,
    producer: 'booking',
    payload: { orderId: order.id },
  });
});
```

Receive (in a controller):

```ts
@EventPattern(EVENT_TYPES.ORDER_CREATED)
async onOrderCreated(@Payload() event: EventEnvelope<{ orderId: string }>) {
  await this.dataSource.transaction((manager) =>
    this.inbox.process(manager, 'payments.order-created', event, () =>
      this.payments.start(manager, event.payload.orderId),
    ),
  );
}
```

Details, and the traps, are in the two pages that follow.

## Rules that are easy to break

1. **Never call `ClientProxy.emit` yourself.** That is the dual write (save, then send, and one can fail) the outbox exists to prevent. Always use `EventPublisher`.
2. **Publish inside the transaction, and `await` it.** Pass the transaction's `manager`, not the `DataSource`.
3. **Write through the same `manager` in your inbox work**, so the "processed" record commits or rolls back with your changes.
4. **Use a unique, stable consumer name per handler** in `EventInbox.process`.
5. **Add event names to `EVENT_TYPES`**, not as string literals in a handler.
