import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
  ACCESS_TOKEN_TYPE,
} from '@epita-adhd/contracts';
import { JwtSigner } from '@nestjs/authentication';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';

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
    }).compile();

    app = moduleFixture.createNestApplication();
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

  it('/health/live (GET) needs no access token', () => {
    return request(app.getHttpServer()).get('/health/live').expect(200);
  });
});
