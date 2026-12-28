import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ACCESS_TOKEN_TTL,
  REFRESH_TOKEN_ABSOLUTE_TTL,
  REFRESH_TOKEN_TTL,
  REFRESH_TOKEN_TTL_SECONDS,
  TTL_PATTERN,
} from './token-lifetimes';

describe('TTL_PATTERN', () => {
  it.each(['30s', '1m', '15m', '1h', '12h', '7d', '90d'])('accepts %s', (ttl) => {
    expect(TTL_PATTERN.test(ttl)).toBe(true);
  });

  it.each(['', '900', '0m', '01m', '1.5h', '-5m', '15', 'm', '15w', '15m ', ' 15m'])(
    'rejects %j',
    (ttl) => {
      expect(TTL_PATTERN.test(ttl)).toBe(false);
    }
  );
});

describe('token lifetimes', () => {
  it('gives the refresh token lifetime in seconds, derived from the same value', () => {
    expect(REFRESH_TOKEN_TTL).toBe('30d');
    expect(REFRESH_TOKEN_TTL_SECONDS).toBe(30 * 24 * 60 * 60);
  });

  it('keeps the refresh token family alive longer than a single refresh token', () => {
    expect(REFRESH_TOKEN_ABSOLUTE_TTL).toBe('90d');
  });

  it('gives an access token a short default lifetime', () => {
    expect(DEFAULT_ACCESS_TOKEN_TTL).toBe('15m');
  });
});
