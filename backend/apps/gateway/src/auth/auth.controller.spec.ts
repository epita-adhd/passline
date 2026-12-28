import 'reflect-metadata';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
  ACCESS_TOKEN_TYPE,
  type AuthResult,
} from '@epita-adhd/contracts';
import { AccessTokenAuthModule } from '@epita-adhd/nest-auth';
import { CorrelationModule, ErrorsModule, HealthModule } from '@epita-adhd/nest-observability';
import { ApiRequestService } from '@epita-adhd/nest-transport';
import { JwtSigner } from '@nestjs/authentication';
import {
  HttpException,
  ServiceUnavailableException,
  UnauthorizedException,
  type INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppController } from '../app.controller';
import { AppService } from '../app.service';
import { AuthModule } from './auth.module';

const USER = '7f0c3c1e-6c1f-4d63-9a43-0f6f3a3b1a11';
const TENANT = '0b6f2a9e-6f1c-4a58-8d5b-2f3c9a4d1e01';

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const publicKeyFile = join(mkdtempSync(join(tmpdir(), 'gateway-auth-')), 'jwt-public.pem');
writeFileSync(publicKeyFile, publicKey.export({ type: 'spki', format: 'pem' }));
const accessToken = () =>
  new JwtSigner({
    key: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string,
    alg: 'ES256',
    issuer: ACCESS_TOKEN_ISSUER,
    audience: ACCESS_TOKEN_AUDIENCE,
    type: ACCESS_TOKEN_TYPE,
  }).sign({ sub: USER, role: 'attendee', memberships: { [TENANT]: 'organizer' } });

const issued: AuthResult = {
  tokens: {
    accessToken: 'the.access.jwt',
    refreshToken: 'the-refresh-token',
    expiresIn: 900,
    refreshExpiresIn: 2_592_000,
  },
  user: { id: USER, name: 'Ada', role: 'attendee', memberships: { [TENANT]: 'organizer' } },
};

describe('sign-in through the gateway', () => {
  let app: INestApplication;
  const identity = { post: jest.fn() };

  beforeAll(async () => {
    process.env.AUTH_COOKIE_SECURE = 'true';
    const moduleRef = await Test.createTestingModule({
      imports: [
        CorrelationModule,
        ErrorsModule,
        HealthModule.forRoot({ database: false }),
        AccessTokenAuthModule.forRoot({ publicKeyFile }),
        AuthModule,
      ],
      controllers: [AppController],
      providers: [AppService],
    })
      .overrideProvider(ApiRequestService)
      .useValue(identity)
      .compile();

    app = moduleRef.createNestApplication();
    app.enableCsrfProtection({ trustedOrigins: [] });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    delete process.env.AUTH_COOKIE_SECURE;
  });

  beforeEach(() => {
    identity.post.mockReset();
  });

  const cookiesOf = (response: request.Response): Record<string, string> =>
    Object.fromEntries(
      ((response.headers['set-cookie'] ?? []) as unknown as string[]).map((cookie) => [
        cookie.split('=')[0]!,
        cookie,
      ])
    );

  describe('POST /auth/login', () => {
    const credentials = { email: 'ada@example.com', password: 'correct horse' };

    it('asks identity, and puts the tokens in HttpOnly cookies', async () => {
      identity.post.mockResolvedValue(issued);

      const response = await request(app.getHttpServer()).post('/auth/login').send(credentials);

      expect(response.status).toBe(200);
      expect(identity.post).toHaveBeenCalledWith('http://identity:3000/auth/login', credentials);
      const cookies = cookiesOf(response);
      expect(cookies.access_token).toContain('access_token=the.access.jwt');
      expect(cookies.access_token).toContain('Path=/;');
      expect(cookies.refresh_token).toContain('refresh_token=the-refresh-token');
      expect(cookies.refresh_token).toContain('Path=/api/auth;');
      for (const cookie of Object.values(cookies)) {
        expect(cookie).toContain('HttpOnly');
        expect(cookie).toContain('SameSite=Strict');
        expect(cookie).toContain('Secure');
      }
    });

    it('answers with who signed in and when the session ends, and with no token', async () => {
      identity.post.mockResolvedValue(issued);

      const response = await request(app.getHttpServer()).post('/auth/login').send(credentials);

      expect(response.body).toEqual({ expiresIn: 900, user: issued.user });
      expect(JSON.stringify(response.body)).not.toContain('the.access.jwt');
      expect(JSON.stringify(response.body)).not.toContain('the-refresh-token');
    });

    it('sets no cookie when identity refuses the credentials', async () => {
      identity.post.mockRejectedValue(new UnauthorizedException('Invalid email or password'));

      const response = await request(app.getHttpServer()).post('/auth/login').send(credentials);

      expect(response.status).toBe(401);
      expect(response.headers['set-cookie']).toBeUndefined();
    });

    it('does not trust a malformed answer from identity', async () => {
      identity.post.mockResolvedValue({ tokens: { accessToken: 'x' } });

      const response = await request(app.getHttpServer()).post('/auth/login').send(credentials);

      expect(response.status).toBeGreaterThanOrEqual(500);
      expect(response.headers['set-cookie']).toBeUndefined();
    });

    it('answers 400 to a body that is not a login, without calling identity', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'not-an-email', password: '' });

      expect(response.status).toBe(400);
      expect(identity.post).not.toHaveBeenCalled();
    });

    it('needs no access token', async () => {
      identity.post.mockResolvedValue(issued);

      const response = await request(app.getHttpServer()).post('/auth/login').send(credentials);

      expect(response.status).not.toBe(401);
    });
  });

  describe('POST /auth/refresh', () => {
    it('spends the refresh token of the cookie and sets both cookies again', async () => {
      identity.post.mockResolvedValue(issued);

      const response = await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Cookie', 'refresh_token=old-refresh-token');

      expect(response.status).toBe(200);
      expect(identity.post).toHaveBeenCalledWith('http://identity:3000/auth/refresh', {
        refreshToken: 'old-refresh-token',
      });
      expect(Object.keys(cookiesOf(response)).sort()).toEqual(['access_token', 'refresh_token']);
      expect(response.body).toEqual({ expiresIn: 900, user: issued.user });
    });

    it('answers 401 with no refresh token cookie, without calling identity', async () => {
      const response = await request(app.getHttpServer()).post('/auth/refresh');

      expect(response.status).toBe(401);
      expect(response.body.code).toBe('missing_refresh_token');
      expect(identity.post).not.toHaveBeenCalled();
    });

    it('ignores a refresh token sent in the body: only the cookie counts', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: 'from-the-body' });

      expect(response.status).toBe(401);
      expect(identity.post).not.toHaveBeenCalled();
    });

    it('clears both cookies when identity refuses the token, so the browser stops sending it', async () => {
      identity.post.mockRejectedValue(new UnauthorizedException('reused'));

      const response = await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Cookie', 'refresh_token=spent');

      expect(response.status).toBe(401);
      const cookies = cookiesOf(response);
      expect(cookies.access_token).toContain('access_token=;');
      expect(cookies.refresh_token).toContain('refresh_token=;');
      expect(cookies.refresh_token).toContain('Path=/api/auth');
    });

    it('keeps the cookies when identity is only unavailable: the token may still be good', async () => {
      identity.post.mockRejectedValue(new ServiceUnavailableException());

      const response = await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Cookie', 'refresh_token=fine');

      expect(response.status).toBe(503);
      expect(response.headers['set-cookie']).toBeUndefined();
    });
  });

  describe('POST /auth/logout', () => {
    it('revokes the session at identity and clears both cookies', async () => {
      identity.post.mockResolvedValue(undefined);

      const response = await request(app.getHttpServer())
        .post('/auth/logout')
        .set('Cookie', 'refresh_token=mine');

      expect(response.status).toBe(204);
      expect(identity.post).toHaveBeenCalledWith('http://identity:3000/auth/logout', {
        refreshToken: 'mine',
      });
      const cookies = cookiesOf(response);
      expect(cookies.access_token).toContain('access_token=;');
      expect(cookies.refresh_token).toContain('refresh_token=;');
    });

    it('clears the cookies even with no refresh token, and has nothing to revoke', async () => {
      const response = await request(app.getHttpServer()).post('/auth/logout');

      expect(response.status).toBe(204);
      expect(identity.post).not.toHaveBeenCalled();
      expect(Object.keys(cookiesOf(response)).sort()).toEqual(['access_token', 'refresh_token']);
    });

    it('clears the cookies and says so when identity could not revoke the session', async () => {
      identity.post.mockRejectedValue(new HttpException('down', 503));

      const response = await request(app.getHttpServer())
        .post('/auth/logout')
        .set('Cookie', 'refresh_token=mine');

      expect(response.status).toBe(503);
      expect(Object.keys(cookiesOf(response)).sort()).toEqual(['access_token', 'refresh_token']);
    });
  });

  describe('every other route', () => {
    it('needs the access token cookie', async () => {
      expect((await request(app.getHttpServer()).get('/')).status).toBe(401);
    });

    it('lets a valid access token cookie through', async () => {
      const response = await request(app.getHttpServer())
        .get('/')
        .set('Cookie', `access_token=${accessToken()}`);

      expect(response.status).toBe(200);
    });

    it('does not take the token from the Authorization header', async () => {
      const response = await request(app.getHttpServer())
        .get('/')
        .set('Authorization', `Bearer ${accessToken()}`);

      expect(response.status).toBe(401);
    });

    it('leaves the health routes public', async () => {
      expect((await request(app.getHttpServer()).get('/health/live')).status).toBe(200);
    });
  });

  describe('a request from another site', () => {
    const login = () => request(app.getHttpServer()).post('/auth/login');
    const credentials = { email: 'ada@example.com', password: 'correct horse' };

    beforeEach(() => identity.post.mockResolvedValue(issued));

    it.each([
      ['Sec-Fetch-Site: cross-site', { 'Sec-Fetch-Site': 'cross-site' }],
      ['Sec-Fetch-Site: same-site (another subdomain)', { 'Sec-Fetch-Site': 'same-site' }],
      ['an Origin of another host', { Origin: 'https://evil.example' }],
    ])('is refused with 403 when it comes with %s', async (_name, headers) => {
      const response = await login().set(headers).send(credentials);

      expect(response.status).toBe(403);
      expect(identity.post).not.toHaveBeenCalled();
      expect(response.headers['set-cookie']).toBeUndefined();
    });

    it('is refused when it carries the access token cookie of a signed-in user', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/logout')
        .set('Sec-Fetch-Site', 'cross-site')
        .set('Cookie', `access_token=${accessToken()}; refresh_token=mine`);

      expect(response.status).toBe(403);
      expect(identity.post).not.toHaveBeenCalled();
    });

    it.each([
      ['Sec-Fetch-Site: same-origin', { 'Sec-Fetch-Site': 'same-origin' }],
      ['the gateway own Origin', { Origin: 'http://127.0.0.1', Host: '127.0.0.1' }],
      ['no browser headers at all (another service, curl)', {}],
    ])('is accepted when it comes with %s', async (_name, headers) => {
      const response = await login().set(headers).send(credentials);

      expect(response.status).toBe(200);
    });

    it('may still read: a GET is never checked', async () => {
      const response = await request(app.getHttpServer())
        .get('/health/live')
        .set('Sec-Fetch-Site', 'cross-site');

      expect(response.status).toBe(200);
    });
  });
});
