import 'reflect-metadata';
import { TENANT_ID_KEY } from '@epita-adhd/contracts';
import {
  ConsoleLogger,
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
import { LoggingModule, exitOnStartupError } from './logging.module';
import { TypeOrmLogger } from './typeorm-logger';

const CORRELATION_ID = '3b241101-e2bb-4255-8caf-4136c566a962';
const TENANT_ID = '7f0c3c1e-6c1f-4d63-9a43-0f6f3a3b1a11';

const lines: any[] = [];
const stream = { write: (line: string) => void lines.push(JSON.parse(line)) };

/** Like a TypeORM error, which carries the values of the failed query. */
const sqlError = () =>
  Object.assign(new Error('insert failed', { cause: new Error('connection lost') }), {
    parameters: ['hash123'],
  });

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

  @Get('crash-string')
  crashString() {
    throw 'no stock';
  }

  @Get('log-error')
  logError() {
    this.logger.error({ err: sqlError(), error: sqlError() }, 'Insert failed');
  }

  @Get('log-no-error')
  logNoError() {
    this.logger.error({ err: null, error: 'no stock' }, 'Not an error');
  }

  @Get('secrets')
  secrets() {
    const user = { password: 'leak', refreshToken: 'leak', name: 'Bob' };
    this.logger.log({ token: 'leak', user, dto: { user, users: [user] } }, 'Signed in bob@x.io');
    return user;
  }

  @Get('unsupported')
  unsupported() {
    const url = new URL('http://booking:3000?code=leak');
    const err = Object.assign(new Error('refused'), { url });
    this.logger.log({ url, holdId: 'h1', password: 'leak', err }, 'Calling booking');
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

  it('lose only the fields that cannot be checked, instead of throwing', async () => {
    const response = await request('/unsupported');

    expect(response.status).toBe(200);
    const line = await lineWith('Calling booking');
    expect(line).toMatchObject({
      ...ids,
      level: 'info',
      context: 'TestController',
      holdId: 'h1',
      password: '[HIDDEN]',
      err: { message: 'refused' },
      fieldsDropped: ['url'],
    });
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
    expect(failure.err.stack).toContain('connection lost');
    expect(JSON.stringify(lines)).not.toContain('hash123');
  });

  it('keep only the type, message and stack of an error object', async () => {
    await request('/log-error');

    const fields = {
      type: 'Error',
      message: expect.stringContaining('insert failed'),
      stack: expect.stringContaining('insert failed'),
    };
    const line = await lineWith('Insert failed');
    expect(line.err).toEqual(fields);
    expect(line.error).toEqual(fields);
  });

  it('keep the reason when what was thrown or logged is not an error', async () => {
    await request('/crash-string');
    await request('/log-no-error');

    const failure = await lineWith('GET /crash-string failed with 500');
    expect(failure.err).toEqual({ message: 'no stock' });
    const line = await lineWith('Not an error');
    expect(line).toMatchObject({ err: { message: 'null' }, error: { message: 'no stock' } });
  });
});

describe('logging something unusual', () => {
  const frozenError = () => Object.freeze(new Error('frozen'));
  const unreadableError = () =>
    Object.defineProperty(new Error(), 'message', {
      get() {
        throw new Error('unreadable');
      },
    });

  it.each<[string, unknown[], object]>([
    // What `fetch` rejects with on a timeout. `redact` throws on it.
    [
      'a timeout under any name',
      [{ reason: new DOMException('too slow', 'TimeoutError'), holdId: 'h1' }, 'Odd'],
      { msg: 'Odd', holdId: 'h1', reason: { message: 'too slow' } },
    ],
    ['an unsupported format argument', ['Odd %j', new URL('http://x.io')], { msg: 'Odd %j' }],
    [
      'a frozen error',
      [{ err: frozenError(), reason: frozenError() }, 'Odd'],
      { msg: 'Odd', err: { message: 'frozen' }, reason: { message: 'frozen' } },
    ],
    [
      'an error that cannot be read',
      [{ err: unreadableError() }, 'Odd'],
      { msg: 'Odd', fieldsDropped: ['context', 'err'] },
    ],
  ])('writes the line, without throwing, for %s', (_case, args, expected) => {
    const [message, ...rest] = args;
    new Logger('Odd').warn(message, ...rest);

    expect(lines).toEqual([expect.objectContaining({ level: 'warn' })]);
    expect(lines[0]).toMatchObject(expected);
  });

  it('keeps the query values out, whatever the name of the error', () => {
    new Logger('Odd').error({ reason: sqlError() }, 'Odd');

    expect(lines[0].reason).toEqual({
      type: 'Error',
      message: expect.stringContaining('insert failed'),
      stack: expect.stringContaining('connection lost'),
    });
  });
});

describe('a service that fails to start', () => {
  it('logs why, then exits', () => {
    const exit = vi.spyOn(process, 'exit').mockReturnValue(undefined as never);
    exitOnStartupError(new Error('no broker'));

    expect(lines).toEqual([
      expect.objectContaining({
        level: 'fatal',
        msg: 'The service failed to start',
        err: expect.objectContaining({ message: 'no broker' }),
      }),
    ]);
    expect(exit).toHaveBeenCalledWith(1);
    exit.mockRestore();
  });

  it('logs why in JSON and at once, although `main.ts` has not set the logger yet', async () => {
    let linesWhileStarting = 0;

    @Module({
      imports: [LoggingModule.forRoot({ service: 'test', stream })],
      providers: [
        {
          provide: 'DATABASE',
          useFactory: async () => {
            await new Promise((resolve) => setTimeout(resolve, 10));
            new TypeOrmLogger().logMigration('Migration "AddHolds" failed, error: no table');
            linesWhileStarting = lines.length;
            throw sqlError();
          },
        },
      ],
    })
    class FailingModule {}

    // As in a new process, where no app has set its logger
    Logger.overrideLogger(new ConsoleLogger());
    await expect(
      NestFactory.create(FailingModule, { bufferLogs: true, abortOnError: false })
    ).rejects.toThrow('insert failed');
    expect(linesWhileStarting).toBeGreaterThan(0);

    expect(await lineWith('Migration "AddHolds" failed, error: no table')).toMatchObject({
      level: 'error',
      context: 'TypeORM',
    });
    expect((await lineWith('insert failed')).err.stack).toContain('insert failed');
    expect(JSON.stringify(lines)).not.toContain('hash123');
  });
});

describe('request lines', () => {
  it('keep the IDs when the client gives up', async () => {
    await request('/wait', { signal: AbortSignal.timeout(50) }).catch(() => undefined);

    expect(await lineWith('request aborted')).toMatchObject({ ...ids, status: null });
  });

  it('have no route when the URL matches none', async () => {
    await request('/unknown');
    const line = await lineWith('request completed');

    expect(line).toMatchObject({ path: '/unknown', status: 404 });
    expect(line).not.toHaveProperty('route');
  });

  it('are not written for health checks', async () => {
    await request('/health/live');
    await request('/holds/5');
    await lineWith('request completed');

    expect(lines.filter((line) => line.path?.startsWith('/health/'))).toEqual([]);
  });
});
