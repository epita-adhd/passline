import { readFileSync } from 'node:fs';
import {
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
  ACCESS_TOKEN_TYPE,
} from '@epita-adhd/contracts';
import { publicKeyId } from '@epita-adhd/nest-auth';
import type { AuthenticationModuleOptions, Duration } from '@nestjs/authentication';

/** How long an access token lives when `JWT_ACCESS_TOKEN_TTL` is not set. */
export const DEFAULT_ACCESS_TOKEN_TTL = '15m';

/** A whole number followed by `s`, `m`, `h` or `d`: `30s`, `15m`, `1h`, `7d`. */
const TTL_PATTERN = /^[1-9]\d*(s|m|h|d)$/;

const SECONDS_PER_UNIT = { s: 1, m: 60, h: 3600, d: 86_400 } as const;

/** The seconds in a lifetime such as `30d`. */
function ttlSeconds(ttl: string): number {
  const unit = ttl.slice(-1) as keyof typeof SECONDS_PER_UNIT;
  return Number(ttl.slice(0, -1)) * SECONDS_PER_UNIT[unit];
}

/**
 * How long a refresh token lives, and how long a family of them (one sign-in, rotated again and
 * again) lives at most. These are the defaults of `@nestjs/authentication`, written down so the
 * lifetime of the cookie the gateway sets (`REFRESH_TOKEN_TTL_SECONDS`) is the same number.
 */
export const REFRESH_TOKEN_TTL = '30d';
export const REFRESH_TOKEN_ABSOLUTE_TTL = '90d';
export const REFRESH_TOKEN_TTL_SECONDS = ttlSeconds(REFRESH_TOKEN_TTL);

/**
 * The lifetime of an access token, from `JWT_ACCESS_TOKEN_TTL`.
 *
 * A bare number is refused on purpose. `@nestjs/authentication` counts it in milliseconds where
 * `@nestjs/jwt` counts seconds, so `900` would silently give tokens that last under a second.
 * Failing at startup is better than signing tokens with a lifetime nobody meant.
 */
export function parseAccessTokenTtl(value: string | undefined): Duration {
  const ttl = value?.trim() || DEFAULT_ACCESS_TOKEN_TTL;

  if (!TTL_PATTERN.test(ttl)) {
    throw new Error(
      `JWT_ACCESS_TOKEN_TTL must be a whole number followed by s, m, h or d (for example 15m or 1h), got "${value}"`
    );
  }
  return ttl as Duration;
}

/** Reads the private key of the identity service, the only one that can sign access tokens. */
export function readSigningKey(file: string | undefined): string {
  if (!file) {
    throw new Error('JWT_PRIVATE_KEY_FILE must name the file that holds the private key (PEM)');
  }

  const pem = readFileSync(file, 'utf8');
  if (!pem.includes('BEGIN PRIVATE KEY')) {
    throw new Error(`${file} is not a PKCS#8 PEM private key (BEGIN PRIVATE KEY)`);
  }
  return pem;
}

/** What `AuthenticationModule` needs to sign access tokens (ES256) and to rotate refresh tokens. */
export function authenticationOptions(
  env: Record<string, string | undefined> = process.env
): AuthenticationModuleOptions {
  const key = readSigningKey(env.JWT_PRIVATE_KEY_FILE);

  return {
    accessToken: {
      key,
      alg: 'ES256',
      kid: publicKeyId(key),
      issuer: ACCESS_TOKEN_ISSUER,
      audience: ACCESS_TOKEN_AUDIENCE,
      type: ACCESS_TOKEN_TYPE,
      ttl: parseAccessTokenTtl(env.JWT_ACCESS_TOKEN_TTL),
    },
    refreshToken: { ttl: REFRESH_TOKEN_TTL, absoluteTtl: REFRESH_TOKEN_ABSOLUTE_TTL },
  };
}
