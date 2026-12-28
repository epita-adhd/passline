import 'reflect-metadata';
import { CorrelationModule, ErrorsModule } from '@epita-adhd/nest-observability';
import {
  BadRequestException,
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

  @Get('coded')
  coded() {
    throw new BadRequestException({
      message: 'A tenant is required',
      errorCode: 'tenant_required',
    });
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

  @Get('call/coded')
  callCoded() {
    return this.apiRequest.get(`${baseUrl}/coded`);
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

function request(path: string) {
  return fetch(`${baseUrl}${path}`, {
    headers: { 'X-Correlation-Id': CORRELATION_ID },
  });
}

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

  it('passes on the code of the error of the other service', async () => {
    const response = await request('/call/coded');

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      detail: 'A tenant is required',
      code: 'tenant_required',
    });
  });

  it('answers 503 when the other service is unreachable', async () => {
    const response = await request('/call/unreachable');

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: 'service_unavailable' });
  });

  it('answers 504 when the other service takes more than 3 seconds', async () => {
    const response = await request('/call/slow');

    expect(response.status).toBe(504);
    expect(await response.json()).toMatchObject({ code: 'service_timeout' });
  });
});
