import { randomUUID } from 'node:crypto';
import {
  CAUSATION_ID_KEY,
  CORRELATION_ID_KEY,
  EventEnvelope,
  TENANT_ID_KEY,
  correlationIdSchema,
  tenantIdSchema,
} from '@epita-adhd/contracts';
import type { PreRequestHook } from '@nestjs/common';
import type { ClsService } from 'nestjs-cls';
import { Observable } from 'rxjs';
import { z } from 'zod';

type ReceivedEvent = Partial<EventEnvelope<{ tenantId?: unknown } | null>> | null | undefined;

/**
 * Handles every event in a context holding its IDs, as the HTTP middlewares do for a
 * request. Logs, published events and tenant transactions read them from there:
 * - correlation ID: the one of the event, or a new one if it has none,
 * - causation ID: the `eventId` of the event,
 * - tenant: `payload.tenantId`, if the event has one.
 *
 * `startEventConsumer` registers it. It runs before the guards and interceptors.
 */
export function eventContextHook(cls: ClsService): PreRequestHook {
  return (context, next) =>
    // The handler starts when it is subscribed to, so that has to happen inside the context
    new Observable((subscriber) =>
      cls.run(() => {
        const event = context.switchToRpc().getData<ReceivedEvent>();

        cls.set(
          CORRELATION_ID_KEY,
          correlationIdSchema.safeParse(event?.correlationId).data ?? randomUUID()
        );
        cls.set(CAUSATION_ID_KEY, z.uuid().safeParse(event?.eventId).data);
        cls.set(TENANT_ID_KEY, tenantIdSchema.safeParse(event?.payload?.tenantId).data);

        return next().subscribe(subscriber);
      })
    );
}
