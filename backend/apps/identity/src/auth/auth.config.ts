import { readFileSync } from 'node:fs';
import {
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
  ACCESS_TOKEN_TYPE,
  DEFAULT_ACCESS_TOKEN_TTL,
  REFRESH_TOKEN_ABSOLUTE_TTL,
  REFRESH_TOKEN_TTL,
  TTL_PATTERN,
} from '@epita-adhd/contracts';
import { publicKeyId } from '@epita-adhd/nest-auth';
import type { AuthenticationModuleOptions, Duration } from '@nestjs/authentication';

/** The lifetime of an access token, from `JWT_ACCESS_TOKEN_TTL`. */
export function parseAccessTokenTtl(value: string | undefined): Duration {
  const ttl = value?.trim() || DEFAULT_ACCESS_TOKEN_TTL;

  if (!TTL_PATTERN.test(ttl)) {
    throw new Error(
      `JWT_ACCESS_TOKEN_TTL must be a whole number followed by s, m, h or d (for example 15m or 1h), got "${value}"`
    );
  }
  return ttl as Duration;
}

/** Reads the private key of the identity service. */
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
