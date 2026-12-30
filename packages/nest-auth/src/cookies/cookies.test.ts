import 'reflect-metadata';
import { Controller, Get, INestApplication, Post, Req, Res } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Request, Response } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  clearAuthCookies,
  readCookie,
  readRefreshToken,
  setAuthCookies,
  type AuthCookieOptions,
} from './cookies';

const tokens = {
  accessToken: 'access.jwt.value',
  refreshToken: 'opaque-refresh-value',
  expiresIn: 900,
  refreshExpiresIn: 2_592_000,
};

describe('readCookie', () => {
  it('finds a cookie among others', () => {
    expect(readCookie('a=1; access_token=abc; b=2', 'access_token')).toBe('abc');
  });

  it('takes the first cookie of that name', () => {
    expect(readCookie('access_token=first; access_token=second', 'access_token')).toBe('first');
  });

  it('does not take a cookie whose name only ends with the name', () => {
    expect(readCookie('not_access_token=abc', 'access_token')).toBeUndefined();
  });

  it('decodes a percent-encoded value and strips quotes', () => {
    expect(readCookie('access_token="a%20b"', 'access_token')).toBe('a b');
  });

  it('returns a value that is not valid percent-encoding as it is', () => {
    expect(readCookie('access_token=%E0%A4%A', 'access_token')).toBe('%E0%A4%A');
  });

  it.each([undefined, '', 'garbage', 'access_token'])('has nothing in %j', (header) => {
    expect(readCookie(header, 'access_token')).toBeUndefined();
  });
});

describe('the auth cookies', () => {
  const secure: AuthCookieOptions = { secure: true, refreshPath: '/api/auth' };
  let app: INestApplication;
  let options: AuthCookieOptions = secure;

  @Controller()
  class TestController {
    @Post('set')
    set(@Res({ passthrough: true }) response: Response) {
      setAuthCookies(response, tokens, options);
      return { ok: true };
    }

    @Post('clear')
    clear(@Res({ passthrough: true }) response: Response) {
      clearAuthCookies(response, options);
      return { ok: true };
    }

    @Get('refresh-token')
    refreshToken(@Req() req: Request) {
      return { refreshToken: readRefreshToken(req) ?? null };
    }
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ controllers: [TestController] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const cookiesOf = (response: request.Response) =>
    Object.fromEntries(
      (response.headers['set-cookie'] as unknown as string[]).map((cookie) => [
        cookie.split('=')[0],
        cookie,
      ])
    );

  it('sets the access token for every path and the refresh token only for its own path', async () => {
    options = secure;
    const cookies = cookiesOf(await request(app.getHttpServer()).post('/set'));

    expect(cookies.access_token).toContain('access_token=access.jwt.value');
    expect(cookies.access_token).toContain('Path=/;');
    expect(cookies.refresh_token).toContain('refresh_token=opaque-refresh-value');
    expect(cookies.refresh_token).toContain('Path=/api/auth;');
  });

  it('keeps both out of reach of scripts and of other sites', async () => {
    options = secure;
    const cookies = cookiesOf(await request(app.getHttpServer()).post('/set'));

    for (const cookie of Object.values(cookies)) {
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Strict');
    }
  });

  it('lasts as long as each token', async () => {
    options = secure;
    const cookies = cookiesOf(await request(app.getHttpServer()).post('/set'));

    expect(cookies.access_token).toContain('Max-Age=900');
    expect(cookies.refresh_token).toContain('Max-Age=2592000');
  });

  it('is Secure, unless turned off for local http', async () => {
    options = secure;
    const on = cookiesOf(await request(app.getHttpServer()).post('/set'));
    options = { ...secure, secure: false };
    const off = cookiesOf(await request(app.getHttpServer()).post('/set'));

    expect(on.access_token).toContain('Secure');
    expect(on.refresh_token).toContain('Secure');
    expect(off.access_token).not.toContain('Secure');
    expect(off.refresh_token).not.toContain('Secure');
  });

  it('is cleared with the attributes it was set with', async () => {
    options = secure;
    const set = cookiesOf(await request(app.getHttpServer()).post('/set'));
    const cleared = cookiesOf(await request(app.getHttpServer()).post('/clear'));

    for (const name of ['access_token', 'refresh_token']) {
      expect(cleared[name]).toContain(`${name}=;`);
      expect(cleared[name]).toContain('Expires=Thu, 01 Jan 1970');
      for (const attribute of ['HttpOnly', 'SameSite=Strict', 'Secure']) {
        expect(cleared[name]).toContain(attribute);
      }
      expect(cleared[name]?.match(/Path=[^;]*/)?.[0]).toBe(set[name]?.match(/Path=[^;]*/)?.[0]);
    }
  });

  it('gives the refresh token back from the request cookie', async () => {
    const response = await request(app.getHttpServer())
      .get('/refresh-token')
      .set('Cookie', 'refresh_token=abc123');

    expect(response.body).toEqual({ refreshToken: 'abc123' });
  });

  it('has no refresh token when there is no cookie, or an empty one', async () => {
    expect((await request(app.getHttpServer()).get('/refresh-token')).body).toEqual({
      refreshToken: null,
    });
    expect(
      (await request(app.getHttpServer()).get('/refresh-token').set('Cookie', 'refresh_token='))
        .body
    ).toEqual({ refreshToken: null });
  });
});
