import 'reflect-metadata';
import { createHmac, generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
  ACCESS_TOKEN_TYPE,
  ERROR_CODE,
} from '@epita-adhd/contracts';
import { CurrentUser, JwtSigner, Public, type JwtSignerOptions } from '@nestjs/authentication';
import { Controller, Get, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AccessTokenAuthModule } from './access-token-auth.module';
import type { AuthenticatedPrincipal } from './principal';

const USER = '7f0c3c1e-6c1f-4d63-9a43-0f6f3a3b1a11';
const TENANT = '0b6f2a9e-6f1c-4a58-8d5b-2f3c9a4d1e01';

const newKeys = () => {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  return {
    privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string,
    publicKey: publicKey.export({ type: 'spki', format: 'pem' }) as string,
  };
};

const identity = newKeys();
const stranger = newKeys();

/** The file a service is given the public key in. */
const keyFile = (pem: string) => {
  const file = join(mkdtempSync(join(tmpdir(), 'nest-auth-')), 'key.pem');
  writeFileSync(file, pem);
  return file;
};

const claims = {
  sub: USER,
  role: 'attendee',
  memberships: { [TENANT]: 'organizer' },
};

/** A token as the identity service signs it, unless a test changes one thing about it. */
function sign(
  payload: Record<string, unknown> = claims,
  options: {
    key?: string;
    alg?: 'ES256' | 'HS256';
    issuer?: string;
    audience?: string;
    type?: string;
    now?: () => number;
    ttl?: JwtSignerOptions['ttl'];
  } = {}
) {
  return new JwtSigner({
    key: options.key ?? identity.privateKey,
    alg: options.alg ?? 'ES256',
    issuer: options.issuer ?? ACCESS_TOKEN_ISSUER,
    audience: options.audience ?? ACCESS_TOKEN_AUDIENCE,
    type: options.type ?? ACCESS_TOKEN_TYPE,
    ttl: options.ttl ?? '15m',
    ...(options.now ? { now: options.now } : {}),
    allowShortSecret: true,
  }).sign(payload);
}

const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

@Controller()
class TestController {
  @Get('me')
  me(@CurrentUser() user: AuthenticatedPrincipal) {
    return user;
  }

  @Public()
  @Get('open')
  open() {
    return { open: true };
  }

  @Get('health/live')
  live() {
    return { status: 'ok' };
  }

  // Starts like a public path, but is not below it
  @Get('healthz')
  healthz() {
    return { status: 'ok' };
  }

  @Get('auth/login')
  login() {
    return { login: true };
  }
}

describe('a service that only verifies access tokens', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AccessTokenAuthModule.forRoot({ publicKeyFile: keyFile(identity.publicKey) })],
      controllers: [TestController],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const withCookie = (token: string) =>
    request(app.getHttpServer()).get('/me').set('Cookie', `access_token=${token}`);

  describe('a valid access token in the cookie', () => {
    it('authenticates the user, from the token alone', async () => {
      const response = await withCookie(sign());

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        userId: USER,
        platformRole: 'attendee',
        memberships: { [TENANT]: 'organizer' },
      });
    });

    it('is found among other cookies', async () => {
      const response = await request(app.getHttpServer())
        .get('/me')
        .set('Cookie', `theme=dark; access_token=${sign()}; lang=fr`);

      expect(response.status).toBe(200);
    });
  });

  describe('is refused with a 401', () => {
    it('when there is no cookie', async () => {
      const response = await request(app.getHttpServer()).get('/me');

      expect(response.status).toBe(401);
      expect(response.body.errorCode).toBe(ERROR_CODE.MISSING_CREDENTIALS);
    });

    it('when the token is in the Authorization header instead of the cookie', async () => {
      const response = await request(app.getHttpServer())
        .get('/me')
        .set('Authorization', `Bearer ${sign()}`);

      expect(response.status).toBe(401);
    });

    it('when it is not a token at all', async () => {
      expect((await withCookie('not-a-token')).status).toBe(401);
    });

    it('when it was signed for another issuer', async () => {
      expect((await withCookie(sign(claims, { issuer: 'someone-else' }))).status).toBe(401);
    });

    it('when it was signed for another audience', async () => {
      expect((await withCookie(sign(claims, { audience: 'another-api' }))).status).toBe(401);
    });

    it('when it has expired', async () => {
      const longAgo = () => Date.now() - 60 * 60 * 1000;

      expect((await withCookie(sign(claims, { now: longAgo }))).status).toBe(401);
    });

    it('when it was signed with another private key', async () => {
      expect((await withCookie(sign(claims, { key: stranger.privateKey }))).status).toBe(401);
    });

    it('when its payload was changed after signing', async () => {
      const [header, , signature] = sign().split('.');
      const forged = part({
        ...claims,
        role: 'admin',
        iss: ACCESS_TOKEN_ISSUER,
        aud: ACCESS_TOKEN_AUDIENCE,
        exp: 9_999_999_999,
      });

      expect((await withCookie(`${header}.${forged}.${signature}`)).status).toBe(401);
    });

    it('when it claims HS256 and is signed with the public key as if it were a secret', async () => {
      // The classic algorithm confusion attack: the public key is, by design, known to everyone.
      // The library's signer refuses a PEM as a secret, so the attacker's token is built by hand
      const signingInput = `${part({ alg: 'HS256', typ: ACCESS_TOKEN_TYPE })}.${part({
        ...claims,
        role: 'admin',
        iss: ACCESS_TOKEN_ISSUER,
        aud: ACCESS_TOKEN_AUDIENCE,
        exp: 9_999_999_999,
      })}`;
      const signature = createHmac('sha256', identity.publicKey)
        .update(signingInput)
        .digest('base64url');

      expect((await withCookie(`${signingInput}.${signature}`)).status).toBe(401);
    });

    it('when it claims no algorithm at all', async () => {
      const unsigned = `${part({ alg: 'none', typ: ACCESS_TOKEN_TYPE })}.${part({
        ...claims,
        iss: ACCESS_TOKEN_ISSUER,
        aud: ACCESS_TOKEN_AUDIENCE,
        exp: 9_999_999_999,
      })}.`;

      expect((await withCookie(unsigned)).status).toBe(401);
    });

    it('when it is another kind of token (a different typ header)', async () => {
      expect((await withCookie(sign(claims, { type: 'JWT' }))).status).toBe(401);
    });

    it.each([
      ['memberships as a list', { ...claims, memberships: [] }],
      ['an unknown platform role', { ...claims, role: 'owner' }],
      ['a tenant that is not a UUID', { ...claims, memberships: { acme: 'organizer' } }],
      ['no subject', { role: 'attendee', memberships: {} }],
    ])('when its claims are not the ones identity signs: %s', async (_name, payload) => {
      const response = await withCookie(sign(payload));

      expect(response.status).toBe(401);
      expect(response.body.errorCode).toBe(ERROR_CODE.INVALID_TOKEN);
    });
  });

  describe('public paths', () => {
    it('need no cookie: a listed path, and a path below it', async () => {
      expect((await request(app.getHttpServer()).get('/health/live')).status).toBe(200);
      expect((await request(app.getHttpServer()).get('/auth/login')).status).toBe(200);
    });

    it('do not cover a path that only starts with the same letters', async () => {
      expect((await request(app.getHttpServer()).get('/healthz')).status).toBe(401);
    });

    it('include a route marked @Public()', async () => {
      expect((await request(app.getHttpServer()).get('/open')).status).toBe(200);
    });

    it('ignore the query string', async () => {
      expect((await request(app.getHttpServer()).get('/health/live?x=/me')).status).toBe(200);
      expect((await request(app.getHttpServer()).get('/me?x=/health')).status).toBe(401);
    });
  });
});

describe('AccessTokenAuthModule.forRoot', () => {
  it('needs a key file that exists', () => {
    expect(() => AccessTokenAuthModule.forRoot({ publicKeyFile: '/no/such/key.pem' })).toThrow(
      /ENOENT/
    );
  });

  it('refuses a private key, so a service cannot be given the power to sign by mistake', () => {
    expect(() =>
      AccessTokenAuthModule.forRoot({ publicKeyFile: keyFile(identity.privateKey) })
    ).toThrow(/PEM public key/);
  });
});
