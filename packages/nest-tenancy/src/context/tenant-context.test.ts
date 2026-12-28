import 'reflect-metadata';
import { CorrelationModule, ErrorsModule } from '@epita-adhd/nest-observability';
import { Controller, Get, INestApplication, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TenantContextModule } from './tenant-context.module';
import { TenantContext } from './tenant-context.service';

const TENANT_A = '7f0c3c1e-6c1f-4d63-9a43-0f6f3a3b1a11';

@Controller()
class TestController {
  constructor(private readonly tenant: TenantContext) {}

  @Get('optional')
  optional() {
    return { tenantId: this.tenant.get() ?? null };
  }

  @Get('required')
  required() {
    return { tenantId: this.tenant.require() };
  }
}

@Module({
  imports: [CorrelationModule, ErrorsModule, TenantContextModule],
  controllers: [TestController],
})
class TestAppModule {}

let app: INestApplication;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [TestAppModule] }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
});

afterAll(async () => {
  await app.close();
});

describe('tenant of a request', () => {
  it('is the one in the X-Tenant-Id header', async () => {
    const response = await request(app.getHttpServer())
      .get('/required')
      .set('X-Tenant-Id', TENANT_A);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ tenantId: TENANT_A });
  });
});

describe('a request without a tenant', () => {
  it('is allowed: attendees act platform-wide', async () => {
    const response = await request(app.getHttpServer()).get('/optional');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ tenantId: null });
  });

  it('is refused by code that requires a tenant', async () => {
    const response = await request(app.getHttpServer()).get('/required');

    expect(response.status).toBe(400);
    expect(response.body.detail).toContain('X-Tenant-Id');
    expect(response.body.code).toBe('tenant_required');
  });
});

describe('a request with a malformed tenant', () => {
  it('is refused with a 400, before reaching any handler', async () => {
    const response = await request(app.getHttpServer())
      .get('/optional')
      .set('X-Tenant-Id', "'; DROP TABLE events; --");

    expect(response.status).toBe(400);
    expect(response.body.detail).toContain('X-Tenant-Id');
    expect(response.body.code).toBe('invalid_tenant_id');
  });
});
