import 'reflect-metadata';
import { EVENT_TYPES } from '@epita-adhd/contracts';
import { Inject, Injectable, Module } from '@nestjs/common';
import { InMemoryOutboxStore, OutboxRelay, OutboxStorage } from '@nestjs/outbox';
import { PostgresOutboxStore } from '@nestjs/outbox/postgres';
import { Test, type TestingModule } from '@nestjs/testing';
import { ClsModule } from 'nestjs-cls';
import { of } from 'rxjs';
import type { EntityManager } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventInbox } from '../consumer';
import { EVENTS_CLIENT, EventPublisher } from '../publisher';
import { EventOutboxModule } from './event-outbox.module';
import { EventsModule } from './events.module';

/** Two feature modules of one service, as in `UsersModule` and `OrdersModule`. */
@Injectable()
class UsersService {
  constructor(@Inject(EventPublisher) readonly events: EventPublisher) {}
}
@Module({ imports: [EventsModule], providers: [UsersService], exports: [UsersService] })
class UsersModule {}

@Injectable()
class OrdersService {
  constructor(
    @Inject(EventPublisher) readonly events: EventPublisher,
    @Inject(EventInbox) readonly inbox: EventInbox
  ) {}
}
@Module({ imports: [EventsModule], providers: [OrdersService], exports: [OrdersService] })
class OrdersModule {}

/** The same two, but each calls `EventOutboxModule.register()` itself: the trap `EventsModule` avoids. */
@Injectable()
class StrayUsersService {
  constructor(@Inject(EventPublisher) readonly events: EventPublisher) {}
}
@Module({
  imports: [EventOutboxModule.register()],
  providers: [StrayUsersService],
  exports: [StrayUsersService],
})
class StrayUsersModule {}
@Injectable()
class StrayOrdersService {
  constructor(@Inject(EventPublisher) readonly events: EventPublisher) {}
}
@Module({
  imports: [EventOutboxModule.register()],
  providers: [StrayOrdersService],
  exports: [StrayOrdersService],
})
class StrayOrdersModule {}

const USER_ID = '0f4a2a0e-6f6a-4a38-9d5e-2f3b9d1f6c11';
const emit = vi.fn((..._args: unknown[]) => of(undefined));

/** Everything that would need a database or a broker, replaced. */
async function compile(...imports: unknown[]): Promise<TestingModule> {
  const moduleRef = await Test.createTestingModule({
    imports: [ClsModule.forRoot({ global: true }), ...(imports as never[])],
  })
    .overrideProvider(PostgresOutboxStore)
    .useValue(new InMemoryOutboxStore())
    .overrideProvider(EVENTS_CLIENT)
    .useValue({ emit })
    .compile();
  await moduleRef.init();
  return moduleRef;
}

/** How many times Nest instantiated `EventOutboxModule`: each one is its own relay and scheduler. */
function outboxInstances(moduleRef: TestingModule): number {
  const { container } = moduleRef as unknown as {
    container: { getModules(): Map<string, { metatype: unknown }> };
  };
  return [...container.getModules().values()].filter(
    (module) => module.metatype === EventOutboxModule
  ).length;
}

beforeAll(() => {
  process.env.OUTBOX_RELAY = 'off'; // no poll loop: the test drives the relay
});
afterAll(() => {
  delete process.env.OUTBOX_RELAY;
});
beforeEach(() => emit.mockClear());

describe('EventsModule', () => {
  let moduleRef: TestingModule;

  beforeAll(async () => {
    moduleRef = await compile(EventsModule, UsersModule, OrdersModule);
  });
  afterAll(() => moduleRef.close());

  it('sets the outbox up once, however many modules of the service import it', () => {
    expect(outboxInstances(moduleRef)).toBe(1);
  });

  it('gives every feature module the same publisher', () => {
    const users = moduleRef.get(UsersService);
    const orders = moduleRef.get(OrdersService);

    expect(users.events).toBe(orders.events);
    expect(users.events).toBeInstanceOf(EventPublisher);
  });

  it('gives a feature module the inbox as well', () => {
    expect(moduleRef.get(OrdersService).inbox).toBeInstanceOf(EventInbox);
  });

  it('sends an event published from a feature module once, through the one relay', async () => {
    const store = moduleRef.get(OutboxStorage).messages as InMemoryOutboxStore;
    const event = await store.transaction((tx) =>
      moduleRef.get(UsersService).events.publish(tx as EntityManager, {
        type: EVENT_TYPES.USER_REGISTERED,
        producer: 'identity',
        payload: { userId: USER_ID },
      })
    );

    await moduleRef.get(OutboxRelay).runOnce();

    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith('user.registered', event);
  });
});

describe('EventOutboxModule.register() imported by two modules (the problem EventsModule solves)', () => {
  it('sets the outbox up twice, and the service fails to start on the duplicate scheduled job', async () => {
    await expect(compile(StrayUsersModule, StrayOrdersModule)).rejects.toThrow(
      /event-inbox-prune.*already exists/
    );
  });
});
