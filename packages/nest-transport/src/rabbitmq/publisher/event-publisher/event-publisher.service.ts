import { randomUUID } from 'node:crypto';
import {
  CAUSATION_ID_KEY,
  CORRELATION_ID_KEY,
  CorrelationId,
  EventEnvelope,
  EventProducer,
  EventType,
  eventEnvelopeSchema,
} from '@epita-adhd/contracts';
import { Injectable, Logger } from '@nestjs/common';
import { Outbox } from '@nestjs/outbox';
import { ClsService } from 'nestjs-cls';
import type { EntityManager } from 'typeorm';
import { z } from 'zod';

export interface PublishEventInput<Payload = unknown> {
  type: EventType;
  payload: Payload;
  producer: EventProducer;
  version?: number;
  /** `eventId` of the event that led to this one. Defaults to the event being handled, if any. */
  causationId?: string | null;
  /** Defaults to the one of the request or event being handled. */
  correlationId?: CorrelationId;
}

/**
 * How a service publishes an event. Provided by `EventOutboxModule.register()`.
 *
 * It builds the envelope (event ID, date, producer, correlation ID), validates it
 * with `eventEnvelopeSchema`, and saves it in the outbox table, in the transaction
 * you pass. Nothing goes to RabbitMQ here: the relay sends it after the commit, and
 * the event never existed if the transaction rolls back. An invalid envelope throws
 * a `ZodError` and saves nothing. Pass a schema as the last argument to check the
 * payload too.
 *
 * @example
 * await this.dataSource.transaction(async (manager) => {
 *   await manager.insert(OrderEntity, order);
 *   await this.events.publish(
 *     manager,
 *     { type: EVENT_TYPES.ORDER_CREATED, producer: 'booking', payload: { orderId } },
 *     z.object({ orderId: z.uuid() }),
 *   );
 * });
 */
@Injectable()
export class EventPublisher {
  private readonly logger = new Logger(EventPublisher.name);

  constructor(
    private readonly outbox: Outbox<EntityManager>,
    private readonly cls: ClsService
  ) {}

  /** Resolves once the event is saved in the transaction, not once it is sent. Await it before the commit. */
  async publish<Payload = unknown>(
    manager: EntityManager,
    input: PublishEventInput<Payload>,
    payloadSchema?: z.ZodType<Payload>
  ): Promise<EventEnvelope<Payload>> {
    const envelope = this.buildEnvelope(input);
    const schema = eventEnvelopeSchema(payloadSchema ?? z.unknown());
    const event = schema.parse(envelope) as EventEnvelope<Payload>;

    // Same ID for the outbox message and the event, so a consumer can spot a redelivery
    await this.outbox.add(manager, { id: event.eventId, topic: event.type, payload: event });

    // Its own ID, because outside a request or an event the logger doesn't know it
    this.logger.log(
      { correlationId: event.correlationId },
      `saved ${event.type} (${event.eventId})`
    );
    return event;
  }

  private buildEnvelope(input: PublishEventInput): EventEnvelope {
    return {
      eventId: randomUUID(),
      type: input.type,
      version: input.version ?? 1,
      occurredAt: new Date().toISOString(),
      producer: input.producer,
      correlationId:
        input.correlationId ??
        this.cls.get<CorrelationId | undefined>(CORRELATION_ID_KEY) ??
        randomUUID(),
      causationId: input.causationId ?? this.cls.get<string | undefined>(CAUSATION_ID_KEY) ?? null,
      payload: input.payload,
    };
  }
}
