import 'reflect-metadata';
import { CORRELATION_ID_KEY, EVENT_TYPES } from '@epita-adhd/contracts';
import { ClientProxy } from '@nestjs/microservices';
import { ClsService } from 'nestjs-cls';
import { defer, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { EventPublisher } from './event-publisher.service';

const CORRELATION_ID = '3b241101-e2bb-4255-8caf-4136c566a962';
const ORDER_ID = '0f4a2a0e-6f6a-4a38-9d5e-2f3b9d1f6c11';

let emit: ReturnType<typeof vi.fn>;
let subscribed: boolean;
let requestCorrelationId: string | undefined;
let publisher: EventPublisher;

beforeEach(() => {
  subscribed = false;
  requestCorrelationId = CORRELATION_ID;
  // Like the real `emit`: cold, so it only counts as sent once subscribed to
  emit = vi.fn(() =>
    defer(() => {
      subscribed = true;
      return of(undefined);
    })
  );
  const client = { emit } as unknown as ClientProxy;
  const cls = {
    get: (key: string) => (key === CORRELATION_ID_KEY ? requestCorrelationId : undefined),
  } as unknown as ClsService;

  publisher = new EventPublisher(client, cls);
});

describe('EventPublisher', () => {
  it('sends a complete envelope, with the event type as routing key', async () => {
    const event = await publisher.publish({
      type: EVENT_TYPES.ORDER_CREATED,
      producer: 'booking',
      payload: { orderId: ORDER_ID },
    });

    expect(emit).toHaveBeenCalledWith('order.created', event);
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

  it('actually sends: waits for the observable', async () => {
    await publisher.publish({ type: EVENT_TYPES.ORDER_CREATED, producer: 'booking', payload: {} });

    expect(subscribed).toBe(true);
  });

  it('gives each event its own ID', async () => {
    const input = { type: EVENT_TYPES.ORDER_CREATED, producer: 'booking' as const, payload: {} };
    const [a, b] = [await publisher.publish(input), await publisher.publish(input)];

    expect(a.eventId).not.toBe(b.eventId);
  });

  it('uses the given version, causation ID and correlation ID', async () => {
    const causationId = '8a1d7b1e-3f0c-4c53-8d44-6a8f3b2e9a10';
    const correlationId = '5c0e0f7e-0a8f-4b8e-9a43-0d3c8f6b2f11';

    const event = await publisher.publish({
      type: EVENT_TYPES.ORDER_CONFIRMED,
      producer: 'booking',
      payload: {},
      version: 2,
      causationId,
      correlationId,
    });

    expect(event).toMatchObject({ version: 2, causationId, correlationId });
  });

  it('starts a new correlation ID outside a request', async () => {
    requestCorrelationId = undefined;

    const event = await publisher.publish({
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
        { type: EVENT_TYPES.ORDER_CREATED, producer: 'booking', payload: { orderId: ORDER_ID } },
        schema
      )
    ).resolves.toBeDefined();
    await expect(
      publisher.publish(
        { type: EVENT_TYPES.ORDER_CREATED, producer: 'booking', payload: { orderId: 'nope' } },
        schema
      )
    ).rejects.toBeInstanceOf(z.ZodError);
  });

  it('rejects an unknown producer', async () => {
    await expect(
      publisher.publish({ type: EVENT_TYPES.ORDER_CREATED, producer: 'nope' as never, payload: {} })
    ).rejects.toBeInstanceOf(z.ZodError);
  });

  it('sends nothing when the envelope is invalid', async () => {
    await expect(
      publisher.publish({ type: 'not.an.event' as never, producer: 'booking', payload: {} })
    ).rejects.toBeInstanceOf(z.ZodError);
    await expect(
      publisher.publish({
        type: EVENT_TYPES.ORDER_CREATED,
        producer: 'booking',
        payload: {},
        version: 0,
      })
    ).rejects.toBeInstanceOf(z.ZodError);
    await expect(
      publisher.publish({
        type: EVENT_TYPES.ORDER_CREATED,
        producer: 'booking',
        payload: {},
        causationId: 'x',
      })
    ).rejects.toBeInstanceOf(z.ZodError);

    expect(emit).not.toHaveBeenCalled();
  });

  it('lets a broker failure reach the caller', async () => {
    emit.mockReturnValue(throwError(() => new Error('broker down')));

    await expect(
      publisher.publish({ type: EVENT_TYPES.ORDER_CREATED, producer: 'booking', payload: {} })
    ).rejects.toThrow('broker down');
  });
});
