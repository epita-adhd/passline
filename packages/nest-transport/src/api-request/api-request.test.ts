import 'reflect-metadata';
import { TENANT_ID_KEY } from '@epita-adhd/contracts';
import { CorrelationModule, ErrorsModule } from '@epita-adhd/nest-observability';
import {
  Body,
  Controller,
  Get,
  Headers,
  INestApplication,
  Logger,
  MiddlewareConsumer,
  Module,
  NotFoundException,
  Post,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ClsServiceManager } from 'nestjs-cls';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ApiRequestModule } from './api-request.module';
import { ApiRequestService } from './api-request.service';

const CORRELATION_ID = '3b241101-e2bb-4255-8caf-4136c566a962';
const TENANT_ID = '7f0c3c1e-6c1f-4d63-9a43-0f6f3a3b1a11';

let baseUrl: string;

/** Plays both roles: `/call/...` is the caller, the other routes are the service being called. */
@Controller()
class TestController {
  constructor(private readonly apiRequest: ApiRequestService) {}

  @Post('echo')
  echo(
    @Headers('x-correlation-id') correlationId: string,
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Body() body: unknown
  ) {
    return { correlationId, tenantId, body };
  }

  @Get('missing')
  missing() {
    throw new NotFoundException('Event not found');
  }

  @Get('slow')
  slow() {
    return new Promise((resolve) => setTimeout(resolve, 3500));
  }

  @Get('call/echo')
  callEcho() {
    return this.apiRequest.post(`${baseUrl}/echo`, { hello: 'world' });
  }

  @Get('call/missing')
  callMissing() {
    return this.apiRequest.get(`${baseUrl}/missing`);
  }

  @Get('call/slow')
  callSlow() {
    return this.apiRequest.get(`${baseUrl}/slow`);
  }

  @Get('call/unreachable')
  callUnreachable() {
    // nothing listens on this port
    return this.apiRequest.get('http://127.0.0.1:65535/reset?code=abc');
  }

  @Get('call/unserializable')
  callUnserializable() {
    return this.apiRequest.post(`${baseUrl}/echo`, { amount: 10n });
  }

  @Get('call/malformed')
  callMalformed() {
    // what a service URL missing from the configuration gives
    return this.apiRequest.get('/reset?code=abc');
  }
}

@Module({
  imports: [CorrelationModule, ErrorsModule, ApiRequestModule],
  controllers: [TestController],
})
class TestModule {
  // nest-tenancy depends on this package, so its middleware is imitated here
  configure(consumer: MiddlewareConsumer) {
    const cls = ClsServiceManager.getClsService();

    consumer
      .apply(
        (request: { headers: Record<string, unknown> }, _response: unknown, next: () => void) =>
          cls.run(() => {
            cls.set(TENANT_ID_KEY, request.headers['x-tenant-id']);
            next();
          })
      )
      .forRoutes('{*path}');
  }
}

let app: INestApplication;

beforeAll(async () => {
  app = await NestFactory.create(TestModule, { logger: false });
  await app.listen(0, '127.0.0.1');
  baseUrl = await app.getUrl();
});

afterAll(async () => {
  await app.close();
});

function request(path: string, headers: Record<string, string> = {}) {
  return fetch(`${baseUrl}${path}`, {
    headers: { 'X-Correlation-Id': CORRELATION_ID, ...headers },
  });
}

/** What pino writes for an error. */
function errWithCause(err: Error | undefined): string {
  return err ? `${err.stack} ${errWithCause(err.cause as Error | undefined)}` : '';
}

describe('ApiRequestService', () => {
  it('sends the correlation ID and the body to the other service', async () => {
    const response = await request('/call/echo');

    expect(await response.json()).toEqual({
      correlationId: CORRELATION_ID,
      body: { hello: 'world' },
    });
  });

  it('sends the tenant to the other service', async () => {
    const response = await request('/call/echo', { 'X-Tenant-Id': TENANT_ID });

    expect(await response.json()).toMatchObject({ tenantId: TENANT_ID });
  });

  it('sends no tenant header when there is no tenant', async () => {
    const response = await request('/call/echo');

    expect(await response.json()).not.toHaveProperty('tenantId');
  });

  it('passes on the error of the other service', async () => {
    const response = await request('/call/missing');

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({
      detail: 'Event not found',
      correlationId: CORRELATION_ID,
    });
  });

  it('answers 503 when the other service is unreachable', async () => {
    const response = await request('/call/unreachable');

    expect(response.status).toBe(503);
  });

  it.each([
    ['unreachable', 'GET http://127.0.0.1:65535/reset got no response: ECONNREFUSED'],
    ['malformed', 'GET /reset got no response: ERR_INVALID_URL'],
  ])('leaves the query string of an %s URL out of the log', async (route, message) => {
    const error = vi.spyOn(Logger.prototype, 'error');
    await request(`/call/${route}`);

    expect(error).toHaveBeenCalledWith(message);
    // The error filter logs the exception too, with the message and stack of its causes
    for (const [logged] of error.mock.calls) {
      expect(errWithCause((logged as { err?: Error }).err)).not.toContain('abc');
    }
    error.mockRestore();
  });

  it('does not blame the other service for a body that cannot be sent', async () => {
    const response = await request('/call/unserializable');

    expect(response.status).toBe(500);
  });

  it('answers 504 when the other service takes more than 3 seconds', async () => {
    const response = await request('/call/slow');

    expect(response.status).toBe(504);
  });
});
