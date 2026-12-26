import type { AccessTokenAuthOptions, AuthCookieOptions } from '@epita-adhd/nest-auth';

type Env = Record<string, string | undefined>;

/**
 * Where the browser sees the sign-in routes: nginx serves the gateway under `/api`. The refresh
 * token cookie is only sent there.
 */
export const REFRESH_COOKIE_PATH = '/api/auth';

/** The public key of the identity service. The gateway has no way to sign a token. */
export function accessTokenAuthOptions(env: Env = process.env): AccessTokenAuthOptions {
  if (!env.JWT_PUBLIC_KEY_FILE) {
    throw new Error('JWT_PUBLIC_KEY_FILE must name the file that holds the public key (PEM)');
  }
  return { publicKeyFile: env.JWT_PUBLIC_KEY_FILE };
}

/**
 * `AUTH_COOKIE_SECURE=false` lets the cookies travel over plain http, for running locally behind
 * nginx without a certificate. Anything else, or nothing, keeps them https-only.
 */
export function authCookieOptions(env: Env = process.env): AuthCookieOptions {
  return {
    secure: env.AUTH_COOKIE_SECURE?.trim().toLowerCase() !== 'false',
    refreshPath: REFRESH_COOKIE_PATH,
  };
}

/**
 * Origins, besides the gateway's own host, that may make requests that change something
 * (`CSRF_TRUSTED_ORIGINS`, comma-separated, such as `https://app.example.com`). None by default.
 */
export function csrfTrustedOrigins(env: Env = process.env): string[] {
  return (env.CSRF_TRUSTED_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}
