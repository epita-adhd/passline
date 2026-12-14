import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AckInterceptor } from './ack-interceptor';
import { rabbitMqOptions } from './consumer.options';
import { startEventConsumer } from './start-event-consumer';

const calls = vi.hoisted(() => [] as string[]);

vi.mock('./dead-letter-queue', () => ({
  setupUnroutableQueue: vi.fn(async () => void calls.push('unroutable queue')),
  setupDeadLetterQueue: vi.fn(async (queue: string) => void calls.push(`dead-letter ${queue}`)),
}));

let app: {
  useGlobalInterceptors: ReturnType<typeof vi.fn>;
  connectMicroservice: ReturnType<typeof vi.fn>;
  startAllMicroservices: ReturnType<typeof vi.fn>;
};

beforeEach(() => {
  calls.length = 0;
  app = {
    useGlobalInterceptors: vi.fn(() => void calls.push('global interceptor')),
    connectMicroservice: vi.fn(() => void calls.push('connect')),
    startAllMicroservices: vi.fn(async () => void calls.push('start')),
  };
});

describe('startEventConsumer', () => {
  it('creates the broker side first, then connects and starts the consumer', async () => {
    await startEventConsumer(app as unknown as INestApplication, 'booking');

    expect(calls).toEqual([
      'unroutable queue',
      'dead-letter booking',
      'global interceptor',
      'connect',
      'start',
    ]);
  });

  it('connects the service queue and lets it inherit the global interceptor', async () => {
    await startEventConsumer(app as unknown as INestApplication, 'booking');

    expect(app.connectMicroservice).toHaveBeenCalledWith(rabbitMqOptions('booking'), {
      inheritAppConfig: true,
    });
    expect(app.useGlobalInterceptors.mock.calls[0]?.[0]).toBeInstanceOf(AckInterceptor);
  });
});
