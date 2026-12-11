import { randomUUID } from 'node:crypto';
import {
  CORRELATION_ID_KEY,
  CorrelationId,
  EventEnvelope,
  EventProducer,
  EventType,
  eventEnvelopeSchema,
} from '@epita-adhd/contracts';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { ClsService } from 'nestjs-cls';
import { lastValueFrom } from 'rxjs';
import { z } from 'zod';
import { EVENTS_CLIENT } from './tokens';

/** What the caller gives to `publish`. The rest of the envelope is filled in. */
export interface PublishEventInput<Payload = unknown> {
  /** What happened, e.g. `EVENT_TYPES.PAYMENT_SUCCEEDED`. Also the routing key. */
  type: EventType;
  /** The data of the event. */
  payload: Payload;
  /** The service that publishes, e.g. `'booking'`. */
  producer: EventProducer;
  /** Version of the payload's shape. Defaults to 1. */
  version?: number;
  /** `eventId` of the event being handled when this one is published. Leave out if a user request led to it. */
  causationId?: string | null;
  /** Defaults to the one of the current request. Only set it when there is no request. */
  correlationId?: CorrelationId;
}

/**
 * The way for a service to publish an event. Add it to the providers of a module
 * that imports `EventsClientModule.register()`.
 *
 * It builds the envelope (event ID, date, producer, correlation ID), validates it
 * with `eventEnvelopeSchema`, then sends it to the `passline.events` exchange
 * with the event type as routing key. Nothing is sent if the envelope is invalid:
 * the `ZodError` is thrown instead.
 *
 * Pass the schema of the payload to check it too.
 *
 * @example
 * await this.events.publish(
 *   { type: EVENT_TYPES.ORDER_CREATED, producer: 'booking', payload: { orderId } },
 *   z.object({ orderId: z.uuid() }),
 * );
 */
@Injectable()
export class EventPublisher {
  private readonly logger = new Logger(EventPublisher.name);

  constructor(
    @Inject(EVENTS_CLIENT) private readonly client: ClientProxy,
    private readonly cls: ClsService
  ) {}

  /** Resolves once the message is handed to the broker. Returns the event that was sent. */
  async publish<Payload = unknown>(
    input: PublishEventInput<Payload>,
    payloadSchema?: z.ZodType<Payload>
  ): Promise<EventEnvelope<Payload>> {
    const envelope = this.buildEnvelope(input);
    const schema = eventEnvelopeSchema(payloadSchema ?? z.unknown());
    const event = schema.parse(envelope) as EventEnvelope<Payload>;

    // `emit` does nothing until it's subscribed to, `lastValueFrom` does that
    await lastValueFrom(this.client.emit(event.type, event));

    this.logger.log(`[${event.correlationId}] published ${event.type} (${event.eventId})`);
    return event;
  }

  private buildEnvelope(input: PublishEventInput): EventEnvelope {
    return {
      eventId: randomUUID(),
      type: input.type,
      version: input.version ?? 1,
      occurredAt: new Date().toISOString(),
      producer: input.producer,
      // Outside a request (e.g. a scheduled job) there is none, so it starts a new action
      correlationId:
        input.correlationId ??
        this.cls.get<CorrelationId | undefined>(CORRELATION_ID_KEY) ??
        randomUUID(),
      causationId: input.causationId ?? null,
      payload: input.payload,
    };
  }
}
