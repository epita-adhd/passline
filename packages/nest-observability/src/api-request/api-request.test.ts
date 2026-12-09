import 'reflect-metadata';
import {
  Body,
  Controller,
  Get,
  Headers,
  INestApplication,
  Module,
  NotFoundException,
  Post,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CorrelationModule } from '../correlation';
import { ErrorsModule } from '../errors';
import { ApiRequestModule } from './api-request.module';
import { ApiRequestService } from './api-request.service';

const CORRELATION_ID = '3b241101-e2bb-4255-8caf-4136c566a962';

let baseUrl: string;

/** Plays both roles: `/call/...` is the caller, the other routes are the service being called. */
@Controller()
class TestController {
  constructor(private readonly apiRequest: ApiRequestService) {}

  @Post('echo')
  echo(@Headers('x-correlation-id') correlationId: string, @Body() body: unknown) {
    return { correlationId, body };
  }

  @Get('missing')
  missing() {
    throw new NotFoundException('Event not found');
  }

  @Get('crash')
  crash() {
    throw new Error('secret internal message');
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
    // nothing listens on port 1
    return this.apiRequest.get('http://127.0.0.1:1');
  }
}

@Module({
  imports: [CorrelationModule, ErrorsModule, ApiRequestModule],
  controllers: [TestController],
})
class TestModule {}

let app: INestApplication;

beforeAll(async () => {
  app = await NestFactory.create(TestModule, { logger: false });
  await app.listen(0, '127.0.0.1');
  baseUrl = await app.getUrl();
});

afterAll(async () => {
  await app.close();
});

function request(path: string, init: RequestInit = {}) {
  return fetch(`${baseUrl}${path}`, {
    ...init,
    headers: { 'X-Correlation-Id': CORRELATION_ID, ...init.headers },
  });
}

describe('correlation ID', () => {
  it('reuses a valid ID and returns it', async () => {
    const response = await request('/call/echo');

    expect(response.headers.get('x-correlation-id')).toBe(CORRELATION_ID);
  });

  it.each(['', 'not-a-uuid'])('replaces the invalid ID "%s"', async (invalid) => {
    const response = await request('/call/echo', { headers: { 'X-Correlation-Id': invalid } });
    const newId = response.headers.get('x-correlation-id');

    expect(newId).toMatch(/^[0-9a-f-]{36}$/);
    expect(await response.json()).toMatchObject({ correlationId: newId });
  });
});

describe('ApiRequestService', () => {
  it('sends the correlation ID and the body to the other service', async () => {
    const response = await request('/call/echo');

    expect(await response.json()).toEqual({
      correlationId: CORRELATION_ID,
      body: { hello: 'world' },
    });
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

  it('answers 504 when the other service takes more than 3 seconds', async () => {
    const response = await request('/call/slow');

    expect(response.status).toBe(504);
  });
});

describe('error responses', () => {
  it('are Problem Details with the correlation ID', async () => {
    const response = await request('/missing?token=abc');

    expect(response.headers.get('content-type')).toContain('application/problem+json');
    expect(await response.json()).toEqual({
      type: 'about:blank',
      title: 'Not Found',
      status: 404,
      detail: 'Event not found',
      instance: '/missing',
      correlationId: CORRELATION_ID,
    });
  });

  it('do not reveal the message of an unexpected error', async () => {
    const response = await request('/crash');

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ detail: 'An unexpected error occurred' });
  });

  it('cover unknown routes', async () => {
    const response = await request('/nope');

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ correlationId: CORRELATION_ID });
  });

  it('keep the correlation ID when the body is not valid JSON', async () => {
    const response = await request('/echo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{',
    });

    expect(response.status).toBe(400);
    expect(response.headers.get('x-correlation-id')).toBe(CORRELATION_ID);
    expect(await response.json()).toMatchObject({ correlationId: CORRELATION_ID });
  });
});
