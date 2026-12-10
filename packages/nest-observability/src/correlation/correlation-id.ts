import { randomUUID } from 'node:crypto';
import { CorrelationId, correlationIdSchema } from '@epita-adhd/contracts';

/**
 * Returns the received correlation ID if it is a valid one, otherwise a new one.
 *
 * The header comes from outside, so anything that isn't a UUID is thrown away
 * instead of being copied into logs and other requests.
 */
export function resolveCorrelationId(received: string | string[] | undefined): CorrelationId {
  const result = correlationIdSchema.safeParse(received);

  return result.success ? result.data : randomUUID();
}
