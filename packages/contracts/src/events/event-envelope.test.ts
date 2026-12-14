import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { eventEnvelopeSchema } from './event-envelope';

const schema = eventEnvelopeSchema(z.object({ orderId: z.uuid() }));

const event = {
  eventId: '3f1c2a9e-5b7d-4c1a-9e2f-8a6b4d0c1e23',
  type: 'payment.succeeded',
  version: 1,
  occurredAt: '2026-12-11T09:30:00.000Z',
  producer: 'payments',
  correlationId: '7a2d9c41-0e8b-4f36-b5a1-2c9d7e4f6a80',
  causationId: null,
  payload: { orderId: 'c4e8b1f2-6a3d-4e97-8c05-1b2f9a7d3e64' },
};

describe('eventEnvelopeSchema', () => {
  it('accepts a well-formed event', () => {
    expect(schema.parse(event)).toEqual(event);
  });

  it('rejects an event with a missing field', () => {
    const { eventId: _, ...withoutId } = event;
    expect(schema.safeParse(withoutId).success).toBe(false);
  });

  it('rejects an unknown event type', () => {
    expect(schema.safeParse({ ...event, type: 'payment.succeded' }).success).toBe(false);
  });

  it('rejects a payload of the wrong shape', () => {
    expect(schema.safeParse({ ...event, payload: {} }).success).toBe(false);
  });
});
