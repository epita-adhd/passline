import 'reflect-metadata';
import { EVENT_TYPES, type EventEnvelope } from '@epita-adhd/contracts';
import { InMemoryOutboxStore, OutboxRelay, OutboxStorage } from '@nestjs/outbox';
import { PostgresOutboxStore } from '@nestjs/outbox/postgres';
import { Test, type TestingModule } from '@nestjs/testing';
import { ClsModule } from 'nestjs-cls';
import { of, throwError } from 'rxjs';
import type { EntityManager } from 'typeorm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { EVENTS_CLIENT, EventPublisher } from '../publisher';
import { EventOutboxModule } from './event-outbox.module';

const ORDER_ID = '0f4a2a0e-6f6a-4a38-9d5e-2f3b9d1f6c11';

let moduleRef: TestingModule;
let publisher: EventPublisher;
let relay: OutboxRelay;
let store: InMemoryOutboxStore;
let emit: ReturnType<typeof vi.fn>;

/** Like `dataSource.transaction()` in a service: commits if `work` returns, rolls back if it throws. */
function inTransaction<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
  return store.transaction((tx) => work(tx as EntityManager));
}

function publishOrderCreated(manager: EntityManager) {
  return publisher.publish<{ orderId: string }>(manager, {
    type: EVENT_TYPES.ORDER_CREATED,
    producer: 'booking',
    payload: { orderId: ORDER_ID },
  });
}

beforeAll(async () => {
  process.env.OUTBOX_RELAY = 'off'; // no poll loop: the test drives the relay
  emit = vi.fn(() => of(undefined));
  moduleRef = await Test.createTestingModule({
    imports: [ClsModule.forRoot({ global: true }), EventOutboxModule.register()],
  })
    // No database here: a plain in-memory store, which the outbox falls back to
    .overrideProvider(PostgresOutboxStore)
    .useValue(new InMemoryOutboxStore())
    // No broker here: the fake records what would be sent to RabbitMQ
    .overrideProvider(EVENTS_CLIENT)
    .useValue({ emit })
    .compile();
  await moduleRef.init();

  publisher = moduleRef.get(EventPublisher);
  relay = moduleRef.get(OutboxRelay);
  store = moduleRef.get(OutboxStorage).messages as InMemoryOutboxStore;
});

afterAll(async () => {
  await moduleRef.close();
  delete process.env.OUTBOX_RELAY;
});

beforeEach(() => {
  emit.mockClear();
  emit.mockImplementation(() => of(undefined));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('EventOutboxModule', () => {
  it('sends the event to RabbitMQ only after the relay picks it up, as the same envelope', async () => {
    const event = await inTransaction((manager) => publishOrderCreated(manager));
    expect(emit).not.toHaveBeenCalled();

    await relay.runOnce();

    // The event type is the routing key, and the envelope is what the consumer receives
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith('order.created', event);
    expect(await relay.stats()).toMatchObject({ pending: 0, deadLetters: 0 });
  });

  it('sends nothing when the transaction rolls back', async () => {
    await expect(
      inTransaction(async (manager) => {
        await publishOrderCreated(manager);
        throw new Error('the order could not be saved');
      })
    ).rejects.toThrow('the order could not be saved');

    expect(await relay.runOnce()).toMatchObject({ claimed: 0 });
    expect(emit).not.toHaveBeenCalled();
  });

  it('tries again when RabbitMQ does not take the event, with the same event ID', async () => {
    emit.mockReturnValueOnce(throwError(() => new Error('broker down')));
    const event = await inTransaction((manager) => publishOrderCreated(manager));

    await relay.runOnce();
    expect(await relay.stats()).toMatchObject({ pending: 1 });

    // Let the retry delay pass
    const later = Date.now() + 10 * 60_000;
    vi.spyOn(Date, 'now').mockReturnValue(later);
    await relay.runOnce();

    expect(emit).toHaveBeenCalledTimes(2);
    const [first, second] = emit.mock.calls.map(([, sent]) => sent as EventEnvelope);
    expect(first.eventId).toBe(event.eventId);
    expect(second.eventId).toBe(event.eventId);
    expect(await relay.stats()).toMatchObject({ pending: 0, deadLetters: 0 });
  });
});
