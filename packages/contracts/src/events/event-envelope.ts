import { z } from 'zod';
import { correlationIdSchema } from '../correlation';
import { EVENT_TYPES } from './event-types';

/** The services that exchange events. */
export const eventProducerSchema = z.enum([
  'identity',
  'catalog',
  'booking',
  'payments',
  'ticketing',
  'notifications',
]);

export type EventProducer = z.infer<typeof eventProducerSchema>;

/** Everything an event carries apart from its payload. */
const eventMetadataSchema = z.object({
  /** Unique ID of this event. Consumers use it to ignore an event they already processed. */
  eventId: z.uuid(),
  /** What happened, e.g. "payment.succeeded". */
  type: z.enum(EVENT_TYPES),
  /** Version of the payload's shape. Goes up when the shape changes in a breaking way. */
  version: z.int().positive(),
  /** When it happened, as an ISO 8601 UTC date, e.g. "2026-12-11T09:30:00.000Z". */
  occurredAt: z.iso.datetime(),
  /** The service that published the event. */
  producer: eventProducerSchema,
  /** The same for every event that comes from one user action. */
  correlationId: correlationIdSchema,
  /** `eventId` of the event that led to this one, or null if a user request did. */
  causationId: z.uuid().nullable(),
});

/** The format shared by all events. */
export type EventEnvelope<Payload = unknown> = z.infer<typeof eventMetadataSchema> & {
  /** The data of this particular kind of event. */
  payload: Payload;
};

/**
 * Builds the schema that validates one kind of event.
 *
 * @example
 * const schema = eventEnvelopeSchema(z.object({ orderId: z.uuid() }));
 * const event = schema.parse(message); // throws if the message is malformed
 */
export function eventEnvelopeSchema<Payload extends z.ZodType>(payload: Payload) {
  return eventMetadataSchema.extend({ payload });
}
