import 'reflect-metadata';
import { TENANT_ID_KEY } from '@epita-adhd/contracts';
import {
  Controller,
  Get,
  INestApplication,
  Logger,
  MiddlewareConsumer,
  Module,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import { ClsServiceManager } from 'nestjs-cls';
import { Logger as JsonLogger } from 'nestjs-pino';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CorrelationModule } from '../correlation';
import { ErrorsModule } from '../errors';
import { LoggingModule } from './logging.module';

const CORRELATION_ID = '3b241101-e2bb-4255-8caf-4136c566a962';
const TENANT_ID = '7f0c3c1e-6c1f-4d63-9a43-0f6f3a3b1a11';

const lines: any[] = [];
const stream = { write: (line: string) => void lines.push(JSON.parse(line)) };

/** Like a TypeORM error, which carries the values of the failed query. */
const sqlError = () => Object.assign(new Error('insert failed'), { parameters: ['hash123'] });

@Controller()
class TestController {
  private readonly logger = new Logger(TestController.name);

  @Get('holds/:id')
  hold() {
    this.logger.log({ holdId: 'h1' }, 'Hold created');
    return 'ok';
  }

  @Get('crash')
  crash() {
    throw sqlError();
  }

  @Get('log-error')
  logError() {
    this.logger.error({ err: sqlError() }, 'Insert failed');
  }

  @Get('secrets')
  secrets() {
    const user = { password: 'leak', refreshToken: 'leak', name: 'Bob' };
    this.logger.log({ token: 'leak', user, dto: { user, users: [user] } }, 'Signed in bob@x.io');
    return user;
  }

  @Get('unsupported')
  unsupported() {
    this.logger.log({ url: new URL('http://booking:3000'), password: 'leak' }, 'Calling booking');
    return 'ok';
  }

  @Get('wait')
  wait() {
    return new Promise((resolve) => setTimeout(() => resolve('ok'), 200));
  }

  @Get('health/live')
  live() {
    return 'ok';
  }
}

@Module({
  imports: [LoggingModule.forRoot({ service: 'test', stream }), CorrelationModule, ErrorsModule],
  controllers: [TestController],
})
class TestModule {
  // nest-tenancy depends on this package, so its middleware is imitated here
  configure(consumer: MiddlewareConsumer) {
    const cls = ClsServiceManager.getClsService();

    consumer
      .apply((request: Request, _response: Response, next: NextFunction) =>
        cls.run(() => {
          cls.set(TENANT_ID_KEY, request.headers['x-tenant-id']);
          next();
        })
      )
      .forRoutes('{*path}');
  }
}

const ids = {
  correlationId: CORRELATION_ID,
  causationId: null,
  tenantId: TENANT_ID,
  userId: null,
};

let app: INestApplication;
let baseUrl: string;

// One app for the whole file: nestjs-pino keeps its first logger for the life of the process
beforeAll(async () => {
  app = await NestFactory.create(TestModule, { bufferLogs: true });
  app.useLogger(app.get(JsonLogger));
  await app.listen(0, '127.0.0.1');
  baseUrl = await app.getUrl();
});

afterAll(async () => {
  await app.close();
});

beforeEach(() => {
  lines.length = 0;
});

function request(path: string, init: RequestInit = {}) {
  return fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      'X-Correlation-Id': CORRELATION_ID,
      'X-Tenant-Id': TENANT_ID,
      Authorization: 'Bearer top-secret',
    },
  });
}

/** Waits for the line: a request's own line is written after its response. */
function lineWith(msg: string) {
  return vi.waitFor(() => {
    const line = lines.find((candidate) => candidate.msg === msg);
    if (!line) throw new Error(`No line "${msg}" in ${JSON.stringify(lines)}`);
    return line;
  });
}

describe('log lines', () => {
  it('have the same fields everywhere in a request', async () => {
    await request('/holds/5?email=bob@x.io');

    expect(await lineWith('Hold created')).toMatchObject({
      ...ids,
      level: 'info',
      service: 'test',
      context: 'TestController',
      holdId: 'h1',
    });
    const line = await lineWith('request completed');
    expect(line).toEqual({
      ...ids,
      level: 'info',
      service: 'test',
      time: expect.any(String),
      msg: 'request completed',
      method: 'GET',
      route: '/holds/:id',
      path: '/holds/5',
      status: 200,
      durationMs: expect.any(Number),
    });
    expect(new Date(line.time).toISOString()).toBe(line.time);
  });

  it('use null for the IDs outside a request', async () => {
    new Logger('Startup').log('outside');

    expect(await lineWith('outside')).toMatchObject({
      correlationId: null,
      causationId: null,
      tenantId: null,
      userId: null,
    });
  });

  it('never contain headers or query strings', async () => {
    await request('/holds/5?email=bob@x.io');
    await lineWith('request completed');

    expect(JSON.stringify(lines)).not.toMatch(/top-secret|bob|x\.io/);
  });

  it('hide sensitive fields, without changing the logged object', async () => {
    const response = await request('/secrets');
    const line = await lineWith('Signed in b***@x.io');
    const hidden = { password: '[HIDDEN]', refreshToken: '[HIDDEN]', name: 'Bob' };

    expect(line).toMatchObject({
      token: '[HIDDEN]',
      user: hidden,
      dto: { user: hidden, users: [hidden] },
    });
    expect(await response.json()).toMatchObject({ password: 'leak' });
  });

  it('lose their extra fields, instead of throwing, when those cannot be checked', async () => {
    const response = await request('/unsupported');

    expect(response.status).toBe(200);
    const line = await lineWith('Calling booking');
    expect(line).toMatchObject({ ...ids, level: 'info', fieldsDropped: true });
    expect(JSON.stringify(line)).not.toContain('leak');
  });

  it('are errors for a 5xx, with the stack and no query values', async () => {
    await request('/crash');

    expect(await lineWith('request errored')).toMatchObject({
      ...ids,
      level: 'error',
      status: 500,
    });
    const failure = await lineWith('GET /crash failed with 500');
    expect(failure.err.stack).toContain('insert failed');
    expect(JSON.stringify(lines)).not.toContain('hash123');
  });

  it('keep only the type, message and stack of an error object', async () => {
    await request('/log-error');

    expect((await lineWith('Insert failed')).err).toEqual({
      type: 'Error',
      message: 'insert failed',
      stack: expect.stringContaining('insert failed'),
    });
  });
});

describe('request lines', () => {
  it('keep the IDs when the client gives up', async () => {
    await request('/wait', { signal: AbortSignal.timeout(50) }).catch(() => undefined);

    expect(await lineWith('request aborted')).toMatchObject({ ...ids, status: null });
  });

  it('are not written for health checks', async () => {
    await request('/health/live');
    await request('/holds/5');
    await lineWith('request completed');

    expect(lines.filter((line) => line.path?.startsWith('/health/'))).toEqual([]);
  });
});
