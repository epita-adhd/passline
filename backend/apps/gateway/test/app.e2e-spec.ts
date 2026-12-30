import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
  ACCESS_TOKEN_TYPE,
} from '@epita-adhd/contracts';
import { StatusClient } from '@epita-adhd/nest-auth';
import { JwtSigner } from '@nestjs/authentication';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { setupApiDocs } from '@app/api-docs';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;
  let keyDirectory: string;
  let token: string;

  beforeAll(async () => {
    // The gateway refuses to start without the public key of identity: write a throwaway one
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    keyDirectory = mkdtempSync(join(tmpdir(), 'gateway-e2e-'));
    const publicKeyFile = join(keyDirectory, 'jwt-public.pem');
    writeFileSync(publicKeyFile, publicKey.export({ type: 'spki', format: 'pem' }));
    process.env.JWT_PUBLIC_KEY_FILE = publicKeyFile;

    token = new JwtSigner({
      key: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string,
      alg: 'ES256',
      issuer: ACCESS_TOKEN_ISSUER,
      audience: ACCESS_TOKEN_AUDIENCE,
      type: ACCESS_TOKEN_TYPE,
    }).sign({
      sub: '7f0c3c1e-6c1f-4d63-9a43-0f6f3a3b1a11',
      role: 'attendee',
      memberships: {},
    });

    // Imported only now: the module reads JWT_PUBLIC_KEY_FILE when it is loaded
    const { AppModule } = await import('./../src/app.module.js');
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      // There is no identity to ask: the user is active
      .overrideProvider(StatusClient)
      .useValue({ lookup: async () => ({ user: 'active' }) })
      .compile();

    app = moduleFixture.createNestApplication();
    // As main.ts does: the Swagger routes are not controllers, so the guard never sees them
    setupApiDocs(app, 'gateway', { ui: true });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    delete process.env.JWT_PUBLIC_KEY_FILE;
    rmSync(keyDirectory, { recursive: true, force: true });
  });

  it('/ (GET) is refused without the access token cookie', () => {
    return request(app.getHttpServer()).get('/').expect(401);
  });

  it('/ (GET) answers with the access token cookie', () => {
    return request(app.getHttpServer())
      .get('/')
      .set('Cookie', `access_token=${token}`)
      .expect(200)
      .expect(/^Hello World/);
  });

  describe('the correlation ID, whatever the guard and the interceptor do', () => {
    const SENT = '3b241101-e2bb-4255-8caf-4136c566a962';
    const spoofed = { 'X-User-Id': SENT, 'X-Platform-Role': 'admin', 'X-Tenant-Role': 'organizer' };

    it('is returned on a request that went through, with identity headers sent by the client', async () => {
      const response = await request(app.getHttpServer())
        .get('/')
        .set('Cookie', `access_token=${token}`)
        .set({ ...spoofed, 'X-Correlation-Id': SENT })
        .expect(200);

      expect(response.headers['x-correlation-id']).toBe(SENT);
    });

    it('is created when the client sent none', async () => {
      const response = await request(app.getHttpServer())
        .get('/')
        .set('Cookie', `access_token=${token}`)
        .set(spoofed)
        .expect(200);

      expect(response.headers['x-correlation-id']).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('is in the refusal of the guard: no access token', async () => {
      const response = await request(app.getHttpServer())
        .get('/')
        .set('X-Correlation-Id', SENT)
        .expect(401);

      expect(response.headers['x-correlation-id']).toBe(SENT);
      expect(response.body.correlationId).toBe(SENT);
    });

    it('is in the refusal of the guard: a tenant the caller is no member of', async () => {
      const response = await request(app.getHttpServer())
        .get('/')
        .set('Cookie', `access_token=${token}`)
        .set({ 'X-Tenant-Id': '0b6f2a9e-6f1c-4a58-8d5b-2f3c9a4d1e01', 'X-Correlation-Id': SENT })
        .expect(403);

      expect(response.headers['x-correlation-id']).toBe(SENT);
      expect(response.body.correlationId).toBe(SENT);
    });

    it('is the same in the header and in the body of a refusal when the client sent a bad one', async () => {
      const response = await request(app.getHttpServer())
        .get('/')
        .set('X-Correlation-Id', 'not-a-uuid')
        .expect(401);

      expect(response.headers['x-correlation-id']).toBe(response.body.correlationId);
      expect(response.body.correlationId).not.toBe('not-a-uuid');
    });
  });

  it.each(['/health/live', '/health/ready'])('%s (GET) needs no access token', (path) => {
    return request(app.getHttpServer()).get(path).expect(200);
  });

  it('/status (GET) needs no access token', () => {
    return request(app.getHttpServer()).get('/status').expect(200);
  });

  it('/docs/services/:name (GET) needs no access token: an unknown service is a 404, not a 401', () => {
    return request(app.getHttpServer()).get('/docs/services/nope').expect(404);
  });

  it.each(['/docs', '/docs/json'])('%s (GET) needs no access token', (path) => {
    // The Swagger page redirects to its trailing slash, which is also served
    return request(app.getHttpServer()).get(path).redirects(1).expect(200);
  });

  describe('the sign-in routes need no access token', () => {
    it('/auth/login (POST) answers for its body, not for the cookie', async () => {
      const response = await request(app.getHttpServer()).post('/auth/login').send({});

      expect(response.status).toBe(400);
    });

    it('/auth/refresh (POST) answers for the missing refresh token', async () => {
      const response = await request(app.getHttpServer()).post('/auth/refresh');

      expect(response.status).toBe(401);
      expect(response.body.code).toBe('missing_refresh_token');
    });

    it('/auth/logout (POST) signs out a browser that has no session', () => {
      return request(app.getHttpServer()).post('/auth/logout').expect(204);
    });
  });
});
