import { randomUUID } from 'node:crypto';

/** Key under which the correlation ID is stored in the request context (nestjs-cls). */
export const CORRELATION_ID_KEY = 'correlationId';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Returns the received correlation ID if it is a valid UUID, otherwise a new one.
 *
 * The header comes from outside, so anything that isn't a UUID is thrown away
 * instead of being copied into logs and other requests.
 */
export function resolveCorrelationId(received: string | string[] | undefined): string {
  if (typeof received === 'string' && UUID_PATTERN.test(received)) {
    return received;
  }

  return randomUUID();
}
