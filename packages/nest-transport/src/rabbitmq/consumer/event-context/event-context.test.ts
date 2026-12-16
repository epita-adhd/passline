import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { EVENT_TYPES, EventType } from '@epita-adhd/contracts';
import { CorrelationModule, ErrorsModule, LoggingModule } from '@epita-adhd/nest-observability';
import {
  CanActivate,
  Controller,
  INestApplication,
  Logger,
  Module,
  UseGuards,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { EventPattern, Payload, RmqContext, RpcException, ServerRMQ } from '@nestjs/microservices';
import { Outbox } from '@nestjs/outbox';
import { ClsService } from 'nestjs-cls';
import { Logger as JsonLogger } from 'nestjs-pino';
import type { EntityManager } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventPublisher } from '../../publisher';
import { AckInterceptor } from '../ack-interceptor';
import { rabbitMqOptions } from '../consumer.options';
import { eventContextHook } from './event-context.hook';

const TENANT_ID = '7f0c3c1e-6c1f-4d63-9a43-0f6f3a3b1a11';
const UUID = /^[0-9a-f-]{36}$/;

const lines: any[] = [];
const stream = { write: (line: string) => void lines.push(JSON.parse(line)) };
const outbox = { add: vi.fn(async () => undefined) };

interface TestEvent {
  correlationId?: string;
  eventId?: string;
  payload?: { tenantId?: string; delay?: number; fail?: boolean };
}

/** What the guard does with the next event. */
let guard: () => boolean;

class TestGuard implements CanActivate {
  canActivate() {
    return guard();
  }
}

@Controller()
class TestController {
  private readonly logger = new Logger(TestController.name);

  constructor(private readonly events: EventPublisher) {}

  @EventPattern(EVENT_TYPES.ORDER_CREATED)
  async onOrderCreated(@Payload() event: TestEvent | null) {
    await new Promise((resolve) => setTimeout(resolve, event?.payload?.delay ?? 0));
    this.logger.log('handling');

    if (event?.payload?.fail) throw new Error('no stock');

    await this.events.publish({} as EntityManager, {
      type: EVENT_TYPES.ORDER_CONFIRMED,
      producer: 'booking',
      payload: {},
    });
  }

  @UseGuards(TestGuard)
  @EventPattern(EVENT_TYPES.ORDER_EXPIRED)
  onOrderExpired(@Payload() _event: TestEvent) {}
}

@Module({
  imports: [LoggingModule.forRoot({ service: 'test', stream }), CorrelationModule, ErrorsModule],
  controllers: [TestController],
  providers: [EventPublisher, { provide: Outbox, useValue: outbox }],
})
class TestModule {}

/** Nest's RabbitMQ server, without the connection: the tests hand it the messages. */
class OfflineServer extends ServerRMQ {
  async listen(callback: () => void) {
    callback();
  }
  async close() {}
}

const server = new OfflineServer(rabbitMqOptions('booking').options!);
let app: INestApplication;

beforeAll(async () => {
  app = await NestFactory.create(TestModule, { bufferLogs: true });
  app.useLogger(app.get(JsonLogger));
  app.useGlobalInterceptors(new AckInterceptor());
  app
    .connectMicroservice(
      { strategy: server },
      { inheritAppConfig: true, deferInitialization: true }
    )
    .registerPreRequestHook(eventContextHook(app.get(ClsService)));
  await app.startAllMicroservices();
});

afterAll(async () => {
  await app.close();
});

beforeEach(() => {
  lines.length = 0;
  outbox.add.mockClear();
});

function newEvent(payload: TestEvent['payload'] = {}) {
  return {
    correlationId: randomUUID(),
    eventId: randomUUID(),
    payload: { tenantId: TENANT_ID, ...payload },
  };
}

function fail(error: Error): never {
  throw error;
}

function idsOf(event: TestEvent) {
  return {
    correlationId: event.correlationId,
    causationId: event.eventId,
    tenantId: TENANT_ID,
    userId: null,
  };
}

/** Delivers an event and returns its channel once the event has been dealt with. */
async function deliver(event: TestEvent | null, type: EventType = EVENT_TYPES.ORDER_CREATED) {
  const channel = { ack: vi.fn(), nack: vi.fn() };
  const ended = () => lines.filter(({ msg }) => /^event (completed|errored)$/.test(msg)).length;
  const before = ended();

  // A copy: the server replaces the methods of the channel it is given
  await server.handleEvent(
    type,
    { pattern: type, data: event },
    new RmqContext([{}, { ...channel }, type])
  );
  await vi.waitFor(() => expect(ended()).toBeGreaterThan(before));

  return channel;
}

const linesWith = (msg: string) => lines.filter((line) => line.msg === msg);

describe('handling an event', () => {
  it('gives the handler the IDs of the event', async () => {
    const event = newEvent();
    await deliver(event);

    expect(linesWith('handling')).toEqual([expect.objectContaining(idsOf(event))]);
  });

  it('links a published event to the one being handled', async () => {
    const event = newEvent();
    await deliver(event);

    expect(outbox.add).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        payload: expect.objectContaining({
          type: 'order.confirmed',
          correlationId: event.correlationId,
          causationId: event.eventId,
        }),
      })
    );
  });

  it('writes one line per event, without its payload', async () => {
    const event = newEvent();
    const channel = await deliver(event);

    expect(linesWith('event completed')).toEqual([
      {
        ...idsOf(event),
        level: 'info',
        service: 'test',
        time: expect.any(String),
        msg: 'event completed',
        event: 'order.created',
        handler: 'onOrderCreated',
        durationMs: expect.any(Number),
      },
    ]);
    expect(channel.ack).toHaveBeenCalledTimes(1);
  });

  it('logs the real error of a failed handler, and rejects the message', async () => {
    const event = newEvent({ fail: true });
    const channel = await deliver(event);

    expect(linesWith('event errored')).toEqual([
      expect.objectContaining({
        ...idsOf(event),
        level: 'error',
        event: 'order.created',
        handler: 'onOrderCreated',
        durationMs: expect.any(Number),
        err: expect.objectContaining({ type: 'Error', message: 'no stock' }),
      }),
    ]);
    // Nest's own line for the exception
    await vi.waitFor(() => expect(lines.filter(({ level }) => level === 'error')).toHaveLength(2));
    expect(JSON.stringify(lines)).not.toContain('TypeError');
    expect(channel.nack).toHaveBeenCalledTimes(1);
    expect(channel.ack).not.toHaveBeenCalled();
  });

  it.each<[string, () => boolean, string]>([
    ['returns false', () => false, 'Event rejected: Forbidden resource'],
    [
      'throws an RpcException',
      () => fail(new RpcException('not allowed')),
      'Event rejected: not allowed',
    ],
    ['throws another error', () => fail(new Error('not allowed')), 'not allowed'],
  ])('logs and rejects an event when a guard %s', async (_case, refuse, message) => {
    guard = refuse;
    const event = newEvent();
    const channel = await deliver(event, EVENT_TYPES.ORDER_EXPIRED);

    expect(linesWith('event errored')).toEqual([
      expect.objectContaining({
        ...idsOf(event),
        event: 'order.expired',
        err: expect.objectContaining({ message }),
      }),
    ]);
    await vi.waitFor(() => expect(channel.nack).toHaveBeenCalledTimes(1));
    expect(channel.ack).not.toHaveBeenCalled();
  });

  it('does not mix the IDs of two events handled at the same time', async () => {
    const slow = newEvent({ delay: 30 });
    const fast = newEvent({ delay: 5 });
    await Promise.all([deliver(slow), deliver(fast)]);
    await vi.waitFor(() => expect(linesWith('event completed')).toHaveLength(2));

    for (const msg of ['handling', 'event completed']) {
      expect(linesWith(msg)).toEqual([
        expect.objectContaining(idsOf(fast)),
        expect.objectContaining(idsOf(slow)),
      ]);
    }
  });

  it.each<[string, TestEvent | null]>([
    ['missing IDs', { payload: {} }],
    ['malformed IDs', { correlationId: 'x', eventId: 'y', payload: { tenantId: 'z' } }],
    ['no content', null],
  ])('still handles an event with %s', async (_case, event) => {
    const channel = await deliver(event);

    expect(linesWith('handling')).toEqual([
      expect.objectContaining({
        correlationId: expect.stringMatching(UUID),
        causationId: null,
        tenantId: null,
      }),
    ]);
    expect(channel.ack).toHaveBeenCalledTimes(1);
  });
});

describe('publishing outside a request or an event', () => {
  it('logs the correlation ID given to the event', async () => {
    const event = await app.get(EventPublisher).publish({} as EntityManager, {
      type: EVENT_TYPES.ORDER_EXPIRED,
      producer: 'booking',
      payload: {},
    });

    expect(linesWith(`saved order.expired (${event.eventId})`)).toEqual([
      expect.objectContaining({ correlationId: event.correlationId, context: 'EventPublisher' }),
    ]);
  });
});
