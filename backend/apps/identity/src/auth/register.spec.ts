import 'reflect-metadata';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  authResultSchema,
  ERROR_CODE,
  EVENT_TYPES,
  eventEnvelopeSchema,
  registeredUserSchema,
  userRegisteredPayloadSchema,
} from '@epita-adhd/contracts';
import { CorrelationModule, ErrorsModule } from '@epita-adhd/nest-observability';
import type { INestApplication } from '@nestjs/common';
import { OutboxRelay } from '@nestjs/outbox';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { compare } from 'bcryptjs';
import { of } from 'rxjs';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { migrations } from '../migrations';
import { UserEntity } from '../users/entities/user.entity';
import { AuthModule } from './auth.module';

const PASSWORD = 'correct horse battery staple';
// The client behind the outbox relay. `nest-transport` does not export the token on purpose
// (services must not send through it), so a test that fakes the broker names it by value.
const EVENTS_CLIENT = 'EVENTS_CLIENT';

describe('sign-up', () => {
  let postgres: StartedPostgreSqlContainer;
  let app: INestApplication;
  let dataSource: DataSource;
  let relay: OutboxRelay;
  const emit = jest.fn((..._args: unknown[]) => of(undefined));
  let counter = 0;

  beforeAll(async () => {
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const keyFile = join(mkdtempSync(join(tmpdir(), 'passline-key-')), 'jwt-private.pem');
    writeFileSync(keyFile, privateKey.export({ type: 'pkcs8', format: 'pem' }) as string);
    process.env.JWT_PRIVATE_KEY_FILE = keyFile;
    // No poll loop: the test drives the relay
    process.env.OUTBOX_RELAY = 'off';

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
        AuthModule,
      ],
    })
      // No broker here: the fake records what would be sent to RabbitMQ
      .overrideProvider(EVENTS_CLIENT)
      .useValue({ emit })
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
    dataSource = app.get(DataSource);
    relay = app.get(OutboxRelay, { strict: false });
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await postgres?.stop();
    delete process.env.JWT_PRIVATE_KEY_FILE;
    delete process.env.OUTBOX_RELAY;
  });

  beforeEach(async () => {
    emit.mockClear();
    // One test's events must not leak into the next one's relay run
    await relay.runOnce();
    emit.mockClear();
  });

  const body = (overrides: Record<string, unknown> = {}) => ({
    email: `new-${++counter}@example.com`,
    name: 'Ada Lovelace',
    password: PASSWORD,
    ...overrides,
  });
  const register = (payload: Record<string, unknown> = body()) =>
    request(app.getHttpServer()).post('/auth/register').send(payload);
  const userCount = (email: string) =>
    dataSource.getRepository(UserEntity).countBy({ email: email.toLowerCase() });

  describe('POST /auth/register', () => {
    it('creates an active attendee and answers with who it is, without any secret', async () => {
      const payload = body({ name: '  Grace  ' });

      const response = await register(payload);

      expect(response.status).toBe(201);
      const user = registeredUserSchema.parse(response.body);
      expect(user).toEqual({
        id: expect.any(String),
        email: payload.email,
        name: 'Grace',
        role: 'attendee',
      });
      expect(JSON.stringify(response.body)).not.toContain(PASSWORD);
      expect(response.body).not.toHaveProperty('passwordHash');
      const stored = await dataSource.getRepository(UserEntity).findOneByOrFail({ id: user.id });
      expect(stored.status).toBe('active');
    });

    it('stores the email in lowercase', async () => {
      const response = await register(body({ email: '  Mixed.Case@Example.COM ' }));

      expect(response.status).toBe(201);
      expect(response.body.email).toBe('mixed.case@example.com');
    });

    it('hashes the password with bcrypt at cost 12 and never stores it', async () => {
      const response = await register();

      const stored = await dataSource
        .getRepository(UserEntity)
        .findOneByOrFail({ id: response.body.id });
      expect(stored.passwordHash).toMatch(/^\$2[aby]\$12\$/);
      expect(stored.passwordHash).not.toContain(PASSWORD);
      expect(await compare(PASSWORD, stored.passwordHash!)).toBe(true);
    });

    it('lets the new user sign in with the password they chose', async () => {
      const payload = body();
      await register(payload);

      const login = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: payload.email, password: PASSWORD });

      expect(login.status).toBe(200);
      expect(authResultSchema.parse(login.body).user.name).toBe('Ada Lovelace');
      const wrong = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: payload.email, password: 'not the password' });
      expect(wrong.status).toBe(401);
    });

    it('ignores a role or status in the body: a sign-up is always an active attendee', async () => {
      const response = await register(body({ role: 'admin', status: 'suspended' }));

      expect(response.status).toBe(201);
      expect(response.body.role).toBe('attendee');
      const stored = await dataSource
        .getRepository(UserEntity)
        .findOneByOrFail({ id: response.body.id });
      expect(stored).toMatchObject({ role: 'attendee', status: 'active' });
    });

    describe('the user.registered event', () => {
      it('is sent to RabbitMQ once the user is committed, with the user and the correlation ID', async () => {
        const correlationId = randomUUID();
        const payload = body();

        const response = await register(payload).set('X-Correlation-Id', correlationId);
        expect(emit).not.toHaveBeenCalled(); // the relay sends it, not the request
        await relay.runOnce();

        expect(emit).toHaveBeenCalledTimes(1);
        const [pattern, message] = emit.mock.calls[0]!;
        expect(pattern).toBe(EVENT_TYPES.USER_REGISTERED);
        const event = eventEnvelopeSchema(userRegisteredPayloadSchema).parse(message);
        expect(event).toMatchObject({
          type: 'user.registered',
          producer: 'identity',
          version: 1,
          correlationId,
          causationId: null,
          payload: { userId: response.body.id, email: payload.email, name: 'Ada Lovelace' },
        });
      });

      it('carries no password and no hash', async () => {
        await register();
        await relay.runOnce();

        expect(emit).toHaveBeenCalledTimes(1);
        const serialized = JSON.stringify(emit.mock.calls);
        expect(serialized).not.toContain(PASSWORD);
        expect(serialized).not.toContain('$2');
        expect(serialized).not.toMatch(/password/i);
      });
    });

    describe('when the email is taken', () => {
      it('answers 409 email_already_registered, keeps the first account and sends no second event', async () => {
        const payload = body();
        const first = await register(payload);
        await relay.runOnce();
        emit.mockClear();

        const second = await register({
          ...payload,
          name: 'Impostor',
          password: 'another password',
        });

        expect(second.status).toBe(409);
        expect(second.body.code).toBe(ERROR_CODE.EMAIL_ALREADY_REGISTERED);
        expect(await userCount(payload.email)).toBe(1);
        const stored = await dataSource
          .getRepository(UserEntity)
          .findOneByOrFail({ id: first.body.id });
        expect(stored.name).toBe('Ada Lovelace');
        await relay.runOnce();
        expect(emit).not.toHaveBeenCalled();
      });

      it('sees the same email in another case as taken', async () => {
        const payload = body();
        await register(payload);

        const response = await register({ ...payload, email: payload.email.toUpperCase() });

        expect(response.status).toBe(409);
        expect(response.body.code).toBe(ERROR_CODE.EMAIL_ALREADY_REGISTERED);
      });

      it('creates just one account when two sign-ups race for it', async () => {
        const payload = body();

        const responses = await Promise.all([register(payload), register(payload)]);

        expect(responses.map((response) => response.status).sort((a, b) => a - b)).toEqual([
          201, 409,
        ]);
        expect(await userCount(payload.email)).toBe(1);
        await relay.runOnce();
        expect(emit).toHaveBeenCalledTimes(1);
      });
    });

    describe('with a body that is not valid', () => {
      it.each([
        ['an email that is not one', { email: 'ada' }],
        ['no name', { name: undefined }],
        ['a password under 8 characters', { password: 'short' }],
        ['a password over 72 bytes', { password: 'x'.repeat(73) }],
      ])('answers 400 for %s and creates nothing', async (_name, overrides) => {
        const users = dataSource.getRepository(UserEntity);
        const before = await users.count();

        const response = await register(body(overrides));

        expect(response.status).toBe(400);
        expect(await users.count()).toBe(before);
        await relay.runOnce();
        expect(emit).not.toHaveBeenCalled();
      });
    });
  });
});
