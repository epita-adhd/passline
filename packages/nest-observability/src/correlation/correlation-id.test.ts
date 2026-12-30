import 'reflect-metadata';
import { CORRELATION_ID_HEADER, correlationIdSchema } from '@epita-adhd/contracts';
import { Controller, Get, INestApplication, Module, Req } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { Request } from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CorrelationModule } from './correlation.module';

const SENT = '3b241101-e2bb-4255-8caf-4136c566a962';

@Controller()
class TestController {
  // What the code behind the middleware gets to see of the request
  @Get('seen')
  seen(@Req() request: Request) {
    return { header: request.headers[CORRELATION_ID_HEADER.toLowerCase()] };
  }
}

@Module({ imports: [CorrelationModule], controllers: [TestController] })
class TestModule {}

describe('the correlation ID of a request', () => {
  let app: INestApplication;
  let baseUrl: string;

  beforeAll(async () => {
    app = await NestFactory.create(TestModule, { logger: false });
    await app.listen(0);
    baseUrl = await app.getUrl();
  });

  afterAll(async () => {
    await app.close();
  });

  const call = async (headers: Record<string, string> = {}) => {
    const response = await fetch(`${baseUrl}/seen`, { headers });

    return {
      returned: response.headers.get(CORRELATION_ID_HEADER),
      seen: ((await response.json()) as { header?: string }).header,
    };
  };

  it('is reused when the client sent a valid one', async () => {
    const { returned, seen } = await call({ [CORRELATION_ID_HEADER]: SENT });

    expect(returned).toBe(SENT);
    expect(seen).toBe(SENT);
  });

  it('is created when the client sent none, and then is the same everywhere', async () => {
    const { returned, seen } = await call();

    expect(correlationIdSchema.safeParse(returned).success).toBe(true);
    expect(seen).toBe(returned);
  });

  it.each(['not-a-uuid', '', 'x'.repeat(500)])(
    'is created when the client sent %j, which is thrown away',
    async (sent) => {
      const { returned, seen } = await call({ [CORRELATION_ID_HEADER]: sent });

      expect(correlationIdSchema.safeParse(returned).success).toBe(true);
      expect(returned).not.toBe(sent);
      expect(seen).toBe(returned);
    }
  );
});
