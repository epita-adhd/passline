import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { ERROR_CODE, statusLookupResultSchema } from '@epita-adhd/contracts';
import { CorrelationModule, ErrorsModule } from '@epita-adhd/nest-observability';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Global, Module, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { migrations } from '../migrations';
import { TenantEntity } from '../tenants/entities/tenant.entity';
import { UserEntity } from '../users/entities/user.entity';
import { StatusesModule } from './statuses.module';

// The cache is the one thing faked: it is the boundary that fails in production (Redis down,
// slow, or flushed). Postgres is real.
const cache = {
  entries: new Map<string, unknown>(),
  get: jest.fn((key: string): Promise<unknown> => Promise.resolve(cache.entries.get(key))),
  set: jest.fn((key: string, value: unknown): Promise<unknown> => {
    cache.entries.set(key, value);
    return Promise.resolve(value);
  }),
};

@Global()
@Module({
  providers: [{ provide: CACHE_MANAGER, useValue: cache }],
  exports: [CACHE_MANAGER],
})
class FakeCacheModule {}

describe('GET /statuses', () => {
  let postgres: StartedPostgreSqlContainer;
  let app: INestApplication;
  let dataSource: DataSource;
  let counter = 0;

  async function createUser(status: 'active' | 'suspended' = 'active') {
    counter += 1;
    return dataSource
      .getRepository(UserEntity)
      .save({ email: `user${counter}@example.com`, name: `User ${counter}`, status });
  }

  async function createTenant(status: 'active' | 'frozen' | 'disabled' = 'active') {
    counter += 1;
    return dataSource
      .getRepository(TenantEntity)
      .save({ name: `Tenant ${counter}`, slug: `tenant-${counter}`, status });
  }

  beforeAll(async () => {
    // Same major version as the identity-db service in docker-compose.yml
    postgres = await new PostgreSqlContainer('postgres:17-alpine').start();

    const moduleRef = await Test.createTestingModule({
      imports: [
        CorrelationModule,
        ErrorsModule,
        TypeOrmModule.forRoot({
          type: 'postgres',
          url: postgres.getConnectionUri(),
          autoLoadEntities: true,
          synchronize: false,
          migrations,
          migrationsRun: true,
        }),
        FakeCacheModule,
        StatusesModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
    dataSource = app.get(DataSource);
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await postgres?.stop();
  });

  beforeEach(() => {
    cache.entries.clear();
    cache.get.mockClear();
    cache.set.mockClear();
  });

  it('answers with the status of a user from the database when the cache is empty', async () => {
    const suspended = await createUser('suspended');

    const response = await request(app.getHttpServer())
      .get('/statuses')
      .query({ userId: suspended.id })
      .expect(200);

    expect(statusLookupResultSchema.parse(response.body)).toEqual({ user: 'suspended' });
  });

  it.each(['active', 'frozen', 'disabled'] as const)(
    'adds the status of the tenant the request names: %s',
    async (status) => {
      const user = await createUser();
      const tenant = await createTenant(status);

      const response = await request(app.getHttpServer())
        .get('/statuses')
        .query({ userId: user.id, tenantId: tenant.id })
        .expect(200);

      expect(response.body).toEqual({ user: 'active', tenant: status });
    }
  );

  it('answers 404 with a code for a user it does not know', async () => {
    const response = await request(app.getHttpServer())
      .get('/statuses')
      .query({ userId: randomUUID() })
      .expect(404);

    expect(response.body.code).toBe(ERROR_CODE.USER_NOT_FOUND);
  });

  it('answers 404 with a code for a tenant it does not know', async () => {
    const user = await createUser();

    const response = await request(app.getHttpServer())
      .get('/statuses')
      .query({ userId: user.id, tenantId: randomUUID() })
      .expect(404);

    expect(response.body.code).toBe(ERROR_CODE.TENANT_NOT_FOUND);
  });

  describe('with the cache', () => {
    async function lookup(userId: string, tenantId?: string) {
      const response = await request(app.getHttpServer())
        .get('/statuses')
        .query({ userId, tenantId })
        .expect(200);

      return response.body;
    }

    it('answers from the cache without asking the database again', async () => {
      const user = await createUser();
      const tenant = await createTenant();
      await lookup(user.id, tenant.id);

      // Changed behind the cache's back: only a read of the database would see it
      await dataSource.getRepository(UserEntity).update(user.id, { status: 'suspended' });
      await dataSource.getRepository(TenantEntity).update(tenant.id, { status: 'frozen' });

      expect(await lookup(user.id, tenant.id)).toEqual({ user: 'active', tenant: 'active' });
    });

    it('keeps what it caches for 60 seconds at most', async () => {
      const user = await createUser('suspended');

      await lookup(user.id);

      expect(cache.set).toHaveBeenCalledWith(expect.any(String), 'suspended', 60_000);
    });

    it('answers from the database when the cache cannot be read', async () => {
      const user = await createUser('suspended');
      cache.get.mockRejectedValueOnce(new Error('Redis is down'));

      expect(await lookup(user.id)).toEqual({ user: 'suspended' });
    });

    it('answers when the cache cannot be written', async () => {
      const user = await createUser('suspended');
      cache.set.mockRejectedValueOnce(new Error('Redis is down'));

      expect(await lookup(user.id)).toEqual({ user: 'suspended' });
    });

    it('does not wait for the cache to be written', async () => {
      const user = await createUser('suspended');
      cache.set.mockReturnValueOnce(new Promise(() => undefined));

      expect(await lookup(user.id)).toEqual({ user: 'suspended' });
    });

    it('does not wait for a cache that is connected but does not answer', async () => {
      const user = await createUser('suspended');
      cache.get.mockReturnValueOnce(new Promise(() => undefined));
      const started = Date.now();

      expect(await lookup(user.id)).toEqual({ user: 'suspended' });
      expect(Date.now() - started).toBeLessThan(2000);
    });
  });

  it.each([
    ['no user', {}],
    ['a user that is not a UUID', { userId: 'ali' }],
    ['a tenant that is not a UUID', { userId: randomUUID(), tenantId: 'live-nation' }],
  ])('answers 400 for %s', async (_name, query) => {
    await request(app.getHttpServer()).get('/statuses').query(query).expect(400);
  });
});
