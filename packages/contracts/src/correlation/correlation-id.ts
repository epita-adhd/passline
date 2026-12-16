import { z } from 'zod';

/** Header that carries the correlation ID of a user action through every service. */
export const CORRELATION_ID_HEADER = 'X-Correlation-Id';

/** Name of the correlation ID field wherever it is stored, e.g. in the request context. */
export const CORRELATION_ID_KEY = 'correlationId';

/** Name of the field holding the `eventId` of the event being handled, e.g. in the request context. */
export const CAUSATION_ID_KEY = 'causationId';

/** A correlation ID is a UUID. */
export const correlationIdSchema = z.uuid();

export type CorrelationId = z.infer<typeof correlationIdSchema>;
