import 'reflect-metadata';
import { createHash, generateKeyPairSync, randomUUID } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
  ACCESS_TOKEN_TYPE,
  accessTokenClaimsSchema,
  authResultSchema,
  ERROR_CODE,
} from '@epita-adhd/contracts';
import { CorrelationModule, ErrorsModule } from '@epita-adhd/nest-observability';
import { publicKeyId } from '@epita-adhd/nest-auth';
import { JwtVerifier } from '@nestjs/authentication';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { migrations } from '../migrations';
import { BcryptPasswordHasher } from '../password/bcrypt-password-hasher';
import { UserEntity } from '../users/entities/user.entity';
import { AuthModule } from './auth.module';

const PASSWORD = 'correct horse battery staple';

describe('sign-in', () => {
  let postgres: StartedPostgreSqlContainer;
  let app: INestApplication;
  let dataSource: DataSource;
  let counter = 0;

  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' }) as string;
  const verifier = new JwtVerifier({
    key: publicPem,
    issuer: ACCESS_TOKEN_ISSUER,
    audience: ACCESS_TOKEN_AUDIENCE,
    algorithms: ['ES256'],
    type: ACCESS_TOKEN_TYPE,
  });

  beforeAll(async () => {
    const keyFile = join(mkdtempSync(join(tmpdir(), 'passline-key-')), 'jwt-private.pem');
    writeFileSync(keyFile, privateKey.export({ type: 'pkcs8', format: 'pem' }) as string);
    process.env.JWT_PRIVATE_KEY_FILE = keyFile;
    process.env.JWT_ACCESS_TOKEN_TTL = '2m';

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
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    dataSource = app.get(DataSource);
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await postgres?.stop();
    delete process.env.JWT_PRIVATE_KEY_FILE;
    delete process.env.JWT_ACCESS_TOKEN_TTL;
  });

  const newUser = async (overrides: Partial<UserEntity> = {}) => {
    const users = dataSource.getRepository(UserEntity);
    const passwordHash = await app.get(BcryptPasswordHasher).hash(PASSWORD);
    return users.save(
      users.create({
        email: `user-${++counter}@example.com`,
        name: 'Ada',
        passwordHash,
        ...overrides,
      })
    );
  };

  const newTenant = async () => {
    const id = randomUUID();
    await dataSource.query('INSERT INTO tenants (id, name, slug) VALUES ($1, $2, $3)', [
      id,
      'Tenant',
      `tenant-${++counter}`,
    ]);
    return id;
  };

  const addMembership = (userId: string, tenantId: string, role: string) =>
    dataSource.query('INSERT INTO memberships (user_id, tenant_id, role) VALUES ($1, $2, $3)', [
      userId,
      tenantId,
      role,
    ]);

  const login = (email: string, password = PASSWORD) =>
    request(app.getHttpServer()).post('/auth/login').send({ email, password });
  const refresh = (refreshToken: string) =>
    request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken });
  const logout = (refreshToken: string) =>
    request(app.getHttpServer()).post('/auth/logout').send({ refreshToken });

  describe('POST /auth/login', () => {
    it('answers with both tokens and who signed in', async () => {
      const user = await newUser({ name: 'Grace' });

      const response = await login(user.email);

      expect(response.status).toBe(200);
      const result = authResultSchema.parse(response.body);
      expect(result.user).toEqual({
        id: user.id,
        name: 'Grace',
        role: 'attendee',
        memberships: {},
      });
      expect(result.tokens.refreshExpiresIn).toBe(30 * 24 * 60 * 60);
    });

    it('signs in whatever the case of the email', async () => {
      const user = await newUser();

      const response = await login(user.email.toUpperCase());

      expect(response.status).toBe(200);
      expect(authResultSchema.parse(response.body).user.id).toBe(user.id);
    });

    it('signs an ES256 access token that the public key verifies, with the memberships in it', async () => {
      const user = await newUser();
      const [tenantA, tenantB] = [await newTenant(), await newTenant()];
      await addMembership(user.id, tenantA, 'organizer');
      await addMembership(user.id, tenantB, 'door_staff');

      const { tokens } = authResultSchema.parse((await login(user.email)).body);
      const claims = accessTokenClaimsSchema.parse(await verifier.verify(tokens.accessToken));

      expect(claims.sub).toBe(user.id);
      expect(claims.role).toBe('attendee');
      expect(claims.memberships).toEqual({ [tenantA]: 'organizer', [tenantB]: 'door_staff' });
      const header = JSON.parse(
        Buffer.from(tokens.accessToken.split('.')[0]!, 'base64url').toString()
      );
      expect(header).toMatchObject({ alg: 'ES256', typ: 'at+jwt', kid: publicKeyId(publicPem) });
    });

    it('gives the access token the lifetime of JWT_ACCESS_TOKEN_TTL', async () => {
      const user = await newUser();

      const { tokens } = authResultSchema.parse((await login(user.email)).body);
      const claims = await verifier.verify(tokens.accessToken);

      expect(tokens.expiresIn).toBe(120);
      expect(Number(claims.exp) - Number(claims.iat)).toBe(120);
    });

    it('is not signed by anyone but identity: another key does not verify it', async () => {
      const user = await newUser();
      const stranger = generateKeyPairSync('ec', { namedCurve: 'P-256' });
      const other = new JwtVerifier({
        key: stranger.publicKey.export({ type: 'spki', format: 'pem' }) as string,
        issuer: ACCESS_TOKEN_ISSUER,
        audience: ACCESS_TOKEN_AUDIENCE,
        algorithms: ['ES256'],
      });

      const { tokens } = authResultSchema.parse((await login(user.email)).body);

      await expect(other.verify(tokens.accessToken)).rejects.toThrow();
    });

    it('stores the refresh token hashed, never as it was given', async () => {
      const user = await newUser();

      const { tokens } = authResultSchema.parse((await login(user.email)).body);
      const rows: { id: string }[] = await dataSource.query(
        'SELECT id FROM refresh_tokens WHERE user_id = $1',
        [user.id]
      );

      expect(rows).toHaveLength(1);
      expect(rows[0]!.id).not.toBe(tokens.refreshToken);
      expect(rows[0]!.id).toBe(
        createHash('sha256').update(tokens.refreshToken).digest('base64url')
      );
    });

    it('refuses a wrong password, an unknown email, a suspended user and a user with no password the same way', async () => {
      const active = await newUser();
      const suspended = await newUser({ status: 'suspended' });
      const noPassword = await newUser({ passwordHash: null });

      const responses = await Promise.all([
        login(active.email, 'wrong password'),
        login('nobody@example.com'),
        login(suspended.email),
        login(noPassword.email),
      ]);

      for (const response of responses) {
        expect(response.status).toBe(401);
        expect(response.body.code).toBe(ERROR_CODE.INVALID_CREDENTIALS);
        expect(response.body.access_token ?? response.body.tokens).toBeUndefined();
      }
      expect(new Set(responses.map((response) => JSON.stringify(response.body.detail))).size).toBe(
        1
      );
    });

    it.each([
      ['a bad email', { email: 'nope', password: PASSWORD }],
      ['no password', { email: 'ada@example.com' }],
      ['an empty password', { email: 'ada@example.com', password: '' }],
      ['a password over 256 characters', { email: 'ada@example.com', password: 'x'.repeat(257) }],
    ])('answers 400 to %s', async (_name, body) => {
      const response = await request(app.getHttpServer()).post('/auth/login').send(body);

      expect(response.status).toBe(400);
    });
  });

  describe('POST /auth/refresh', () => {
    it('swaps a refresh token for a new pair', async () => {
      const user = await newUser();
      const first = authResultSchema.parse((await login(user.email)).body).tokens;

      const response = await refresh(first.refreshToken);

      expect(response.status).toBe(200);
      const second = authResultSchema.parse(response.body).tokens;
      expect(second.refreshToken).not.toBe(first.refreshToken);
      expect(second.accessToken).not.toBe(first.accessToken);
      await expect(verifier.verify(second.accessToken)).resolves.toMatchObject({ sub: user.id });
    });

    it('reads the memberships again: a removed one is gone, a new one is there', async () => {
      const user = await newUser();
      const [kept, removed, added] = [await newTenant(), await newTenant(), await newTenant()];
      await addMembership(user.id, kept, 'organizer');
      await addMembership(user.id, removed, 'door_staff');
      const first = authResultSchema.parse((await login(user.email)).body).tokens;

      await dataSource.query('DELETE FROM memberships WHERE user_id = $1 AND tenant_id = $2', [
        user.id,
        removed,
      ]);
      await addMembership(user.id, added, 'door_staff');
      const response = await refresh(first.refreshToken);

      const result = authResultSchema.parse(response.body);
      const claims = accessTokenClaimsSchema.parse(
        await verifier.verify(result.tokens.accessToken)
      );
      expect(claims.memberships).toEqual({ [kept]: 'organizer', [added]: 'door_staff' });
      expect(result.user.memberships).toEqual(claims.memberships);
    });

    it('reads the platform role again', async () => {
      const user = await newUser();
      const first = authResultSchema.parse((await login(user.email)).body).tokens;

      await dataSource.getRepository(UserEntity).update({ id: user.id }, { role: 'admin' });
      const result = authResultSchema.parse((await refresh(first.refreshToken)).body);

      expect(result.user.role).toBe('admin');
      await expect(verifier.verify(result.tokens.accessToken)).resolves.toMatchObject({
        role: 'admin',
      });
    });

    it('refuses a suspended user without spending the token', async () => {
      const user = await newUser();
      const first = authResultSchema.parse((await login(user.email)).body).tokens;
      const users = dataSource.getRepository(UserEntity);

      await users.update({ id: user.id }, { status: 'suspended' });
      expect((await refresh(first.refreshToken)).status).toBe(401);

      await users.update({ id: user.id }, { status: 'active' });
      expect((await refresh(first.refreshToken)).status).toBe(200);
    });

    it('treats a refresh token used twice as stolen: the whole family is revoked', async () => {
      const user = await newUser();
      const first = authResultSchema.parse((await login(user.email)).body).tokens;
      const second = authResultSchema.parse((await refresh(first.refreshToken)).body).tokens;

      expect((await refresh(first.refreshToken)).status).toBe(401);
      // the thief used the old token, so the new one the honest user holds is revoked too
      expect((await refresh(second.refreshToken)).status).toBe(401);
    });

    it.each(['not-a-refresh-token', randomUUID()])(
      'refuses an unknown token (%s)',
      async (token) => {
        expect((await refresh(token)).status).toBe(401);
      }
    );

    it('answers 400 without a token in the body', async () => {
      expect((await request(app.getHttpServer()).post('/auth/refresh').send({})).status).toBe(400);
    });
  });

  describe('POST /auth/logout', () => {
    it('revokes the session: the refresh token no longer works', async () => {
      const user = await newUser();
      const { refreshToken } = authResultSchema.parse((await login(user.email)).body).tokens;

      expect((await logout(refreshToken)).status).toBe(204);

      expect((await refresh(refreshToken)).status).toBe(401);
    });

    it('revokes the family: the token a refresh returned is gone as well', async () => {
      const user = await newUser();
      const first = authResultSchema.parse((await login(user.email)).body).tokens;
      const second = authResultSchema.parse((await refresh(first.refreshToken)).body).tokens;

      await logout(second.refreshToken);

      expect((await refresh(second.refreshToken)).status).toBe(401);
    });

    it('leaves the other devices of the user signed in', async () => {
      const user = await newUser();
      const laptop = authResultSchema.parse((await login(user.email)).body).tokens;
      const phone = authResultSchema.parse((await login(user.email)).body).tokens;

      await logout(laptop.refreshToken);

      expect((await refresh(phone.refreshToken)).status).toBe(200);
    });

    it('does not tell whether the token existed', async () => {
      expect((await logout('never-issued')).status).toBe(204);
    });
  });
});
