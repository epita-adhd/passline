import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { authenticationOptions, parseAccessTokenTtl, readSigningKey } from './auth.config';

const writeKey = (pem: string) => {
  const file = join(mkdtempSync(join(tmpdir(), 'passline-key-')), 'key.pem');
  writeFileSync(file, pem);
  return file;
};

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
const publicPem = publicKey.export({ type: 'spki', format: 'pem' }) as string;

describe('parseAccessTokenTtl', () => {
  it('is 15 minutes when nothing is set', () => {
    expect(parseAccessTokenTtl(undefined)).toBe('15m');
    expect(parseAccessTokenTtl('')).toBe('15m');
    expect(parseAccessTokenTtl('   ')).toBe('15m');
  });

  it.each(['30s', '1m', '15m', '1h', '12h', '7d'])('accepts %s', (value) => {
    expect(parseAccessTokenTtl(value)).toBe(value);
  });

  it('ignores spaces around the value', () => {
    expect(parseAccessTokenTtl(' 2h ')).toBe('2h');
  });

  it.each([
    ['a bare number, which the package would read as milliseconds', '900'],
    ['words', '15 minutes'],
    ['zero', '0m'],
    ['a negative number', '-5m'],
    ['a fraction', '1.5h'],
    ['an unknown unit', '2w'],
    ['milliseconds', '500ms'],
    ['a unit alone', 'm'],
  ])('refuses %s', (_name, value) => {
    expect(() => parseAccessTokenTtl(value)).toThrow(/JWT_ACCESS_TOKEN_TTL/);
  });
});

describe('readSigningKey', () => {
  it('reads a PKCS#8 private key from the file', () => {
    expect(readSigningKey(writeKey(privatePem))).toBe(privatePem);
  });

  it('needs a file name', () => {
    expect(() => readSigningKey(undefined)).toThrow(/JWT_PRIVATE_KEY_FILE/);
  });

  it('refuses a public key, so identity is never started with the wrong half', () => {
    expect(() => readSigningKey(writeKey(publicPem))).toThrow(/private key/);
  });

  it('fails clearly when the file does not exist', () => {
    expect(() => readSigningKey('/nonexistent/key.pem')).toThrow(/ENOENT/);
  });
});

describe('authenticationOptions', () => {
  const env = (extra: Record<string, string> = {}) => ({
    JWT_PRIVATE_KEY_FILE: writeKey(privatePem),
    ...extra,
  });

  it('signs ES256 access tokens for the platform, valid 15 minutes by default', () => {
    const { accessToken } = authenticationOptions(env());

    expect(accessToken).toMatchObject({
      alg: 'ES256',
      issuer: 'passline-identity',
      audience: 'passline',
      type: 'at+jwt',
      ttl: '15m',
    });
    expect(accessToken?.kid).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('takes the lifetime from JWT_ACCESS_TOKEN_TTL', () => {
    expect(authenticationOptions(env({ JWT_ACCESS_TOKEN_TTL: '2m' })).accessToken?.ttl).toBe('2m');
  });

  it('refuses to start with a lifetime it cannot read', () => {
    expect(() => authenticationOptions(env({ JWT_ACCESS_TOKEN_TTL: '900' }))).toThrow(
      /JWT_ACCESS_TOKEN_TTL/
    );
  });

  it('rotates refresh tokens that last 30 days, within a family of at most 90', () => {
    expect(authenticationOptions(env()).refreshToken).toEqual({ ttl: '30d', absoluteTtl: '90d' });
  });
});
