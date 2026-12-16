import 'reflect-metadata';
import { CAUSATION_ID_KEY, CORRELATION_ID_KEY, EVENT_TYPES } from '@epita-adhd/contracts';
import { Outbox } from '@nestjs/outbox';
import { ClsService } from 'nestjs-cls';
import { EntityManager } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { EventPublisher } from './event-publisher.service';

const CORRELATION_ID = '3b241101-e2bb-4255-8caf-4136c566a962';
const ORDER_ID = '0f4a2a0e-6f6a-4a38-9d5e-2f3b9d1f6c11';

/** The transaction of the caller. The outbox must write through it, never anywhere else. */
const manager = { name: 'the open transaction' } as unknown as EntityManager;

let add: ReturnType<typeof vi.fn>;
let requestCorrelationId: string | undefined;
let handledEventId: string | undefined;
let publisher: EventPublisher;

beforeEach(() => {
  requestCorrelationId = CORRELATION_ID;
  handledEventId = undefined;
  add = vi.fn(async () => undefined);
  const outbox = { add } as unknown as Outbox<EntityManager>;
  const cls = {
    get: (key: string) =>
      ({ [CORRELATION_ID_KEY]: requestCorrelationId, [CAUSATION_ID_KEY]: handledEventId })[key],
  } as unknown as ClsService;

  publisher = new EventPublisher(outbox, cls);
});

describe('EventPublisher', () => {
  it('saves the event in the outbox, in the given transaction', async () => {
    const event = await publisher.publish(manager, {
      type: EVENT_TYPES.ORDER_CREATED,
      producer: 'booking',
      payload: { orderId: ORDER_ID },
    });

    expect(add).toHaveBeenCalledTimes(1);
    expect(add).toHaveBeenCalledWith(manager, {
      // The outbox message ID is the event ID: consumers deduplicate on it
      id: event.eventId,
      // The event type is the routing key
      topic: 'order.created',
      payload: event,
    });
    expect(event).toMatchObject({
      type: 'order.created',
      version: 1,
      producer: 'booking',
      correlationId: CORRELATION_ID,
      causationId: null,
      payload: { orderId: ORDER_ID },
    });
    expect(event.eventId).toMatch(/^[0-9a-f-]{36}$/);
    expect(new Date(event.occurredAt).toISOString()).toBe(event.occurredAt);
  });

  it('gives each event its own ID', async () => {
    const input = { type: EVENT_TYPES.ORDER_CREATED, producer: 'booking' as const, payload: {} };
    const [a, b] = [
      await publisher.publish(manager, input),
      await publisher.publish(manager, input),
    ];

    expect(a.eventId).not.toBe(b.eventId);
  });

  it('uses the given version, causation ID and correlation ID', async () => {
    const causationId = '8a1d7b1e-3f0c-4c53-8d44-6a8f3b2e9a10';
    const correlationId = '5c0e0f7e-0a8f-4b8e-9a43-0d3c8f6b2f11';

    const event = await publisher.publish(manager, {
      type: EVENT_TYPES.ORDER_CONFIRMED,
      producer: 'booking',
      payload: {},
      version: 2,
      causationId,
      correlationId,
    });

    expect(event).toMatchObject({ version: 2, causationId, correlationId });
  });

  it('is caused by the event being handled, unless told otherwise', async () => {
    handledEventId = '8a1d7b1e-3f0c-4c53-8d44-6a8f3b2e9a10';
    const causationId = '5c0e0f7e-0a8f-4b8e-9a43-0d3c8f6b2f11';
    const input = { type: EVENT_TYPES.ORDER_CONFIRMED, producer: 'booking' as const, payload: {} };

    expect((await publisher.publish(manager, input)).causationId).toBe(handledEventId);
    expect((await publisher.publish(manager, { ...input, causationId })).causationId).toBe(
      causationId
    );
  });

  it('starts a new correlation ID outside a request', async () => {
    requestCorrelationId = undefined;

    const event = await publisher.publish(manager, {
      type: EVENT_TYPES.ORDER_EXPIRED,
      producer: 'booking',
      payload: {},
    });

    expect(z.uuid().safeParse(event.correlationId).success).toBe(true);
    expect(event.correlationId).not.toBe(CORRELATION_ID);
  });

  it('checks the payload against the given schema', async () => {
    const schema = z.object({ orderId: z.uuid() });

    await expect(
      publisher.publish(
        manager,
        { type: EVENT_TYPES.ORDER_CREATED, producer: 'booking', payload: { orderId: ORDER_ID } },
        schema
      )
    ).resolves.toBeDefined();
    await expect(
      publisher.publish(
        manager,
        { type: EVENT_TYPES.ORDER_CREATED, producer: 'booking', payload: { orderId: 'nope' } },
        schema
      )
    ).rejects.toBeInstanceOf(z.ZodError);
  });

  it('rejects an unknown producer', async () => {
    await expect(
      publisher.publish(manager, {
        type: EVENT_TYPES.ORDER_CREATED,
        producer: 'nope' as never,
        payload: {},
      })
    ).rejects.toBeInstanceOf(z.ZodError);
  });

  it('saves nothing when the envelope is invalid', async () => {
    await expect(
      publisher.publish(manager, {
        type: 'not.an.event' as never,
        producer: 'booking',
        payload: {},
      })
    ).rejects.toBeInstanceOf(z.ZodError);
    await expect(
      publisher.publish(manager, {
        type: EVENT_TYPES.ORDER_CREATED,
        producer: 'booking',
        payload: {},
        version: 0,
      })
    ).rejects.toBeInstanceOf(z.ZodError);
    await expect(
      publisher.publish(manager, {
        type: EVENT_TYPES.ORDER_CREATED,
        producer: 'booking',
        payload: {},
        causationId: 'x',
      })
    ).rejects.toBeInstanceOf(z.ZodError);

    expect(add).not.toHaveBeenCalled();
  });

  it('lets an outbox failure reach the caller, so their transaction rolls back', async () => {
    add.mockRejectedValue(new Error('connection terminated'));

    await expect(
      publisher.publish(manager, {
        type: EVENT_TYPES.ORDER_CREATED,
        producer: 'booking',
        payload: {},
      })
    ).rejects.toThrow('connection terminated');
  });
});
