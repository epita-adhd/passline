import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PostgreSqlContainer, StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import request from 'supertest';
import { App } from 'supertest/types';

describe('IdentityController (e2e)', () => {
  let app: INestApplication<App>;
  let postgres: StartedPostgreSqlContainer;
  let keyDirectory: string;

  beforeAll(async () => {
    // Identity refuses to start without its private key: write a throwaway one
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    keyDirectory = mkdtempSync(join(tmpdir(), 'identity-e2e-'));
    const privateKeyFile = join(keyDirectory, 'jwt-private.pem');
    writeFileSync(privateKeyFile, privateKey.export({ type: 'pkcs8', format: 'pem' }));
    process.env.JWT_PRIVATE_KEY_FILE = privateKeyFile;

    // Same major version as the identity-db service in docker-compose.yml
    postgres = await new PostgreSqlContainer('postgres:17-alpine').start();
    process.env.POSTGRES_HOST = postgres.getHost();
    process.env.POSTGRES_PORT = String(postgres.getPort());
    process.env.POSTGRES_USER = postgres.getUsername();
    process.env.POSTGRES_PASSWORD = postgres.getPassword();
    process.env.POSTGRES_DB = postgres.getDatabase();
    // There is no broker here: the events saved in the outbox stay there
    process.env.OUTBOX_RELAY = 'off';
    // Redis is not reached: the cache is replaced below
    process.env.REDIS_HOST = 'localhost';

    // Imported only now: the module reads the POSTGRES_* variables when it is loaded
    const { IdentityModule } = await import('./../src/identity.module.js');
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [IdentityModule],
    })
      .overrideProvider(CACHE_MANAGER)
      .useValue({})
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await postgres?.stop();
    for (const name of [
      'JWT_PRIVATE_KEY_FILE',
      'POSTGRES_HOST',
      'POSTGRES_PORT',
      'POSTGRES_USER',
      'POSTGRES_PASSWORD',
      'POSTGRES_DB',
      'OUTBOX_RELAY',
      'REDIS_HOST',
    ]) {
      delete process.env[name];
    }
    rmSync(keyDirectory, { recursive: true, force: true });
  });

  it('/ (GET)', () => {
    return request(app.getHttpServer()).get('/').expect(200).expect('Hello World!');
  });

  it('/health/ready (GET) pings its database, which the migrations have set up', () => {
    return request(app.getHttpServer()).get('/health/ready').expect(200);
  });

  it('/auth/login (POST) refuses an unknown user with a problem document', async () => {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'nobody@example.com', password: 'whatever' })
      .expect(401);

    expect(response.body).toMatchObject({ status: 401 });
  });
});
