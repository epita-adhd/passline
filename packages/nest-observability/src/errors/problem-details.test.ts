import 'reflect-metadata';
import { ERROR_CODE } from '@epita-adhd/contracts';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  INestApplication,
  Module,
  NotFoundException,
  Post,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CorrelationModule } from '../correlation';
import { ErrorsModule } from './errors.module';

const CORRELATION_ID = '3b241101-e2bb-4255-8caf-4136c566a962';

@Controller()
class TestController {
  @Post('echo')
  echo(@Body() body: unknown) {
    return body;
  }

  @Get('missing')
  missing() {
    throw new NotFoundException('Event not found');
  }

  @Get('coded')
  coded() {
    throw new BadRequestException({
      message: 'A tenant is required',
      errorCode: ERROR_CODE.TENANT_REQUIRED,
    });
  }

  @Get('unlisted-code')
  unlistedCode() {
    throw new BadRequestException({ message: 'Nope', errorCode: 'something_made_up' });
  }

  @Get('crash')
  crash() {
    throw new Error('secret internal message');
  }
}

@Module({
  imports: [CorrelationModule, ErrorsModule],
  controllers: [TestController],
})
class TestModule {}

let app: INestApplication;
let baseUrl: string;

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
    const response = await request('/missing');

    expect(response.headers.get('x-correlation-id')).toBe(CORRELATION_ID);
  });

  it.each(['', 'not-a-uuid'])('replaces the invalid ID "%s"', async (invalid) => {
    const response = await request('/missing', { headers: { 'X-Correlation-Id': invalid } });
    const newId = response.headers.get('x-correlation-id');

    expect(newId).toMatch(/^[0-9a-f-]{36}$/);
    expect(await response.json()).toMatchObject({ correlationId: newId });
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

  it('carry the code of the error when it has one, so clients can tell errors apart', async () => {
    const response = await request('/coded');

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      detail: 'A tenant is required',
      code: 'tenant_required',
    });
  });

  it('have no code when the error has none', async () => {
    const body = await (await request('/missing')).json();

    expect(body).not.toHaveProperty('code');
  });

  it('leave out a code that is not on the shared list, instead of sending it', async () => {
    const response = await request('/unlisted-code');

    expect(response.status).toBe(400);
    expect(await response.json()).not.toHaveProperty('code');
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
