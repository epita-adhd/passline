import {
  accessTokenAuthOptions,
  authCookieOptions,
  csrfTrustedOrigins,
  REFRESH_COOKIE_PATH,
} from './auth.config';

describe('accessTokenAuthOptions', () => {
  it('reads the public key from the file named by JWT_PUBLIC_KEY_FILE', () => {
    expect(accessTokenAuthOptions({ JWT_PUBLIC_KEY_FILE: '/run/jwt/public.pem' })).toEqual({
      publicKeyFile: '/run/jwt/public.pem',
    });
  });

  it('stops the gateway from starting without a key, rather than accepting every token or none', () => {
    expect(() => accessTokenAuthOptions({})).toThrow(/JWT_PUBLIC_KEY_FILE/);
    expect(() => accessTokenAuthOptions({ JWT_PUBLIC_KEY_FILE: '' })).toThrow(
      /JWT_PUBLIC_KEY_FILE/
    );
  });
});

describe('authCookieOptions', () => {
  it('keeps the cookies https-only by default, and sets the refresh cookie path nginx exposes', () => {
    expect(authCookieOptions({})).toEqual({
      secure: true,
      refreshPath: REFRESH_COOKIE_PATH,
    });
    expect(REFRESH_COOKIE_PATH).toBe('/api/auth');
  });

  it.each(['false', 'FALSE', ' false '])(
    'allows plain http with AUTH_COOKIE_SECURE=%j',
    (value) => {
      expect(authCookieOptions({ AUTH_COOKIE_SECURE: value }).secure).toBe(false);
    }
  );

  it.each(['true', '', '0', 'no', 'off'])(
    'stays https-only with AUTH_COOKIE_SECURE=%j: only "false" turns it off',
    (value) => {
      expect(authCookieOptions({ AUTH_COOKIE_SECURE: value }).secure).toBe(true);
    }
  );
});

describe('csrfTrustedOrigins', () => {
  it('has none by default', () => {
    expect(csrfTrustedOrigins({})).toEqual([]);
  });

  it('reads a comma-separated list and ignores blanks', () => {
    expect(
      csrfTrustedOrigins({
        CSRF_TRUSTED_ORIGINS: 'https://app.example.com, https://b.example.com,, ',
      })
    ).toEqual(['https://app.example.com', 'https://b.example.com']);
  });
});
