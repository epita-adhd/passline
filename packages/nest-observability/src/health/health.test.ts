import 'reflect-metadata';
import { AuthenticationModule } from '@nestjs/authentication';
import { Controller, Get, INestApplication, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HealthModule } from './health.module';

@Controller()
class PrivateController {
  @Get('private')
  private() {
    return { private: true };
  }
}

/** A service that checks access tokens, as the gateway does: its guard is global. */
@Module({
  imports: [AuthenticationModule.forRoot({}), HealthModule.forRoot({ database: false })],
  controllers: [PrivateController],
})
class GuardedModule {}

let app: INestApplication;
let baseUrl: string;

beforeAll(async () => {
  app = await NestFactory.create(GuardedModule, { logger: false });
  await app.listen(0, '127.0.0.1');
  baseUrl = await app.getUrl();
});

afterAll(async () => {
  await app.close();
});

describe('health routes in a service that checks access tokens', () => {
  it.each(['/health/live', '/health/ready'])('%s answers without one', async (path) => {
    expect((await fetch(`${baseUrl}${path}`)).status).toBe(200);
  });

  it('are the only public ones: another route still needs one', async () => {
    expect((await fetch(`${baseUrl}/private`)).status).toBe(401);
  });
});
