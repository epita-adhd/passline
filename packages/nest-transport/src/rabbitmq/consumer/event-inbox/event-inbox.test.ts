import 'reflect-metadata';
import { OutboxInbox, OutboxStorage, InMemoryOutboxStore } from '@nestjs/outbox';
import { EntityManager } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EventInbox } from './event-inbox.service';

const EVENT = { eventId: '0f4a2a0e-6f6a-4a38-9d5e-2f3b9d1f6c11' };

let store: InMemoryOutboxStore;
let eventInbox: EventInbox;

/**
 * Runs `work` in a transaction of the store, like `dataSource.transaction()` does
 * in a service: it commits if `work` returns, and rolls back if it throws.
 */
function inTransaction<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
  return store.transaction((tx) => work(tx as EntityManager));
}

beforeEach(() => {
  store = new InMemoryOutboxStore();
  const storage = new OutboxStorage();
  storage.registerSource({ messages: store, inbox: store });
  eventInbox = new EventInbox(new OutboxInbox(storage));
});

describe('EventInbox', () => {
  it('runs the work the first time an event arrives, and returns its result', async () => {
    const work = vi.fn(async () => 'reserved');

    const outcome = await inTransaction((manager) =>
      eventInbox.process(manager, 'ticketing', EVENT, work)
    );

    expect(work).toHaveBeenCalledTimes(1);
    expect(outcome).toEqual({ duplicate: false, result: 'reserved' });
  });
  it('skips an event it has already processed', async () => {
    const work = vi.fn(async () => 'reserved');
    await inTransaction((manager) => eventInbox.process(manager, 'ticketing', EVENT, work));

    const outcome = await inTransaction((manager) =>
      eventInbox.process(manager, 'ticketing', EVENT, work)
    );

    expect(outcome).toEqual({ duplicate: true });
    expect(work).toHaveBeenCalledTimes(1);
  });

  it('processes the same event once for each consumer', async () => {
    const work = vi.fn(async () => undefined);

    await inTransaction((manager) => eventInbox.process(manager, 'ticketing', EVENT, work));
    await inTransaction((manager) => eventInbox.process(manager, 'notifications', EVENT, work));

    expect(work).toHaveBeenCalledTimes(2);
  });

  it('processes two different events', async () => {
    const work = vi.fn(async () => undefined);
    const other = { eventId: '8a1d7b1e-3f0c-4c53-8d44-6a8f3b2e9a10' };

    await inTransaction((manager) => eventInbox.process(manager, 'ticketing', EVENT, work));
    await inTransaction((manager) => eventInbox.process(manager, 'ticketing', other, work));

    expect(work).toHaveBeenCalledTimes(2);
  });

  it('does not remember an event whose work failed, so its redelivery runs again', async () => {
    const work = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('database down'))
      .mockResolvedValueOnce('reserved');

    await expect(
      inTransaction((manager) => eventInbox.process(manager, 'ticketing', EVENT, work))
    ).rejects.toThrow('database down');
    const retry = await inTransaction((manager) =>
      eventInbox.process(manager, 'ticketing', EVENT, work)
    );

    expect(retry).toEqual({ duplicate: false, result: 'reserved' });
  });
});
