# ADR-0001: Use RabbitMQ for domain events

- **Status:** Accepted
- **Date:** 2026-12-10
- **Deciders:** Ali ElRogbany

## Context

Passline has six domain services. Each owns its database, and they communicate through events on a message broker. The project brief asks us to choose RabbitMQ or NATS JetStream.

We need the broker to:

- **Not lose events.** Some of them control money and access. If `order.cancelled` never arrives, Payments does not refund the order and Ticketing does not void its tickets.
- **Deliver one event to several services.** For example, both Booking and Notifications listen to `event.cancelled`.
- **Support retries and a dead-letter queue**, which the architecture requires for Notifications.
- **Expose metrics to Prometheus.**
- **Work well with NestJS 12.**

## Decision

We use **RabbitMQ** for domain events between services.

This ADR does not cover the request/response calls from the gateway to the services.

## Reasons

### 1. Dead-lettering is built in

RabbitMQ can route a failed message to a [dead-letter exchange](https://www.rabbitmq.com/docs/dlx) when a consumer rejects it, when it expires, when its queue is full, or when it exceeds the delivery limit. We only have to configure it.

JetStream has [no built-in dead-letter queue](https://docs.nats.io/learn/jetstream/acknowledgment). When a message reaches `MaxDeliver`, the server stops delivering it and publishes an advisory. We would have to write the code that listens for that advisory and moves the message elsewhere.

### 2. At-least-once delivery with the built-in NestJS transporter

Both brokers can deliver messages at least once: RabbitMQ with [acknowledgements and publisher confirms](https://www.rabbitmq.com/docs/reliability), NATS through [JetStream](https://docs.nats.io/nats-concepts/jetstream). Only [Core NATS](https://docs.nats.io/nats-concepts/core-nats), without JetStream, is at-most-once.

The difference for us is in the framework. The built-in [NestJS NATS transporter](https://github.com/nestjs/nest/blob/master/packages/microservices/server/server-nats.ts) uses Core NATS only, so using JetStream would mean writing our own transporter or depending on a third-party one. The built-in [RabbitMQ transporter](https://docs.nestjs.com/microservices/rabbitmq) already supports manual acknowledgements and dead-letter settings.

### 3. Larger community

RabbitMQ is more widely used, so documentation, examples and answers to problems are easier to find.

| Measured on 2026-12-10     | RabbitMQ                | NATS                                                          |
| -------------------------- | ----------------------- | ------------------------------------------------------------- |
| Stack Overflow questions   | 14,312 (`rabbitmq`)     | 358 (`nats.io`), 70 (`nats-jetstream`)                        |
| Docker Hub image pulls     | about 3.9 billion       | about 270 million                                             |
| npm downloads in past week | 4.8 million (`amqplib`) | 2.0 million (`nats`), 1.4 million (`@nats-io/transport-node`) |

### 4. Prometheus metrics without an extra container

RabbitMQ has a [built-in Prometheus plugin](https://www.rabbitmq.com/docs/prometheus) that serves metrics on port `15692` at `/metrics`. The official Docker image [enables it by default](https://github.com/docker-library/rabbitmq/blob/master/4.4/alpine/Dockerfile).

NATS reports its metrics as JSON, so Prometheus needs a separate [exporter](https://docs.nats.io/learn/monitoring/prometheus-and-dashboards) running next to it.

## Options considered

|                             | RabbitMQ (chosen)        | NATS JetStream                    |
| --------------------------- | ------------------------ | --------------------------------- |
| At-least-once delivery      | Yes                      | Yes                               |
| Dead-letter queue           | Built in                 | We would have to build it         |
| Built-in NestJS transporter | Yes                      | Core NATS only, not JetStream     |
| Prometheus metrics          | Built-in plugin          | Separate exporter                 |
| Replaying past events       | Not with ordinary queues | Yes, messages are kept in streams |
| Community size              | Larger                   | Smaller                           |

## Consequences

### What becomes easier

- Notifications gets its dead-letter queue through configuration.
- Broker metrics are available to Prometheus with no extra service.
- Problems are easier to research.

### What becomes harder

- **No replay.** A message is removed from its queue once acknowledged, so a service added later cannot rebuild its data from past events.
- **Duplicates are possible.** At-least-once delivery means every consumer must handle receiving the same event twice.
- **The NestJS defaults can lose messages.** [By default](https://github.com/nestjs/nest/blob/master/packages/microservices/constants.ts), messages are acknowledged automatically (`noAck: true`) and are not persistent (`persistent: false`). We must override both.
- **Dead-lettering can also lose messages if misconfigured.** It is at-most-once by default, and a message that exceeds the delivery limit of a queue with no dead-letter exchange is dropped.

## Action items

- [x] Add RabbitMQ to `docker-compose.yml`. Publish no broker port: the only published port is the management UI, bound to `127.0.0.1:15672`.
- [x] Use one topic exchange for events and one durable [quorum queue](https://www.rabbitmq.com/docs/quorum-queues) per service. Every service creates its queue (and dead-letter queue) when it starts, even before it handles any event. The queue is bound to the events its handlers listen for as the service starts, so adding a handler needs no manual change on the broker. Replicas of a service share its queue.
- [x] Keep an event that no queue is bound for. The events exchange is declared with an [alternate exchange](https://www.rabbitmq.com/docs/ae), `passline.events.unroutable`, and every service creates the queue behind it. Without this, an event published before its consumer has started is dropped, and the publisher still gets a confirm, so the outbox marks it as sent. Events that land there are replayed by hand.
- [x] Set `noAck: false` and `persistent: true`, and acknowledge a message only after it has been processed. `startEventConsumer` applies `AckInterceptor` to every handler, so a handler cannot forget to.
- [x] Give every queue a dead-letter exchange.
- [x] On every service queue (not on the dead-letter queues, which have no dead-letter exchange of their own), set `dead-letter-strategy: at-least-once`, so a rejected message is not lost while it moves to the dead-letter queue.
- [x] Publish events through a transactional outbox, and have consumers ignore an `eventId` they have already processed. The relay retries a failed publish 20 times over about an hour, then keeps the event in the outbox dead letters until someone requeues it. Inbox records older than 30 days are pruned each night, so a dead-lettered message must be requeued within 30 days, or it is handled again.
- [ ] Set a maximum length on the queues. `overflow: reject-publish` is set, but it only does something once a limit exists: a full queue would then refuse new messages instead of dropping the oldest ones.
- [ ] Define how many times, and how far apart, a message is retried before it is dead-lettered. The NestJS `nackOnInternalError` option does not retry: it rejects without requeueing.
- [ ] Configure Prometheus to scrape RabbitMQ on port `15692`.
