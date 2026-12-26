import { describe, expect, it } from 'vitest';
import {
  authResultSchema,
  authSummarySchema,
  issuedTokensSchema,
  loginRequestSchema,
  refreshRequestSchema,
} from './auth';

const USER = '7f0c3c1e-6c1f-4d63-9a43-0f6f3a3b1a11';
const tokens = { accessToken: 'a', refreshToken: 'r', expiresIn: 900, refreshExpiresIn: 2_592_000 };
const user = { id: USER, name: 'Ada', role: 'attendee', memberships: {} };

describe('loginRequestSchema', () => {
  it('accepts an email and a password', () => {
    expect(
      loginRequestSchema.safeParse({ email: 'ada@example.com', password: 'secret' }).success
    ).toBe(true);
  });

  it('trims and lowercases the email, as the database only holds lowercase emails', () => {
    expect(
      loginRequestSchema.parse({ email: '  Ada@Example.COM ', password: 'secret' }).email
    ).toBe('ada@example.com');
  });

  it.each([
    ['a bad email', { email: 'ada', password: 'secret' }],
    ['an empty password', { email: 'ada@example.com', password: '' }],
    [
      'a password longer than 256 characters',
      { email: 'ada@example.com', password: 'x'.repeat(257) },
    ],
    ['no password', { email: 'ada@example.com' }],
  ])('rejects %s', (_name, body) => {
    expect(loginRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe('refreshRequestSchema', () => {
  it('needs a non-empty refresh token', () => {
    expect(refreshRequestSchema.safeParse({ refreshToken: 'abc' }).success).toBe(true);
    expect(refreshRequestSchema.safeParse({ refreshToken: '' }).success).toBe(false);
    expect(refreshRequestSchema.safeParse({}).success).toBe(false);
  });
});

describe('issuedTokensSchema', () => {
  it('accepts both tokens with their lifetimes in seconds', () => {
    expect(issuedTokensSchema.safeParse(tokens).success).toBe(true);
  });

  it.each([0, -1, 1.5])('rejects an expiresIn of %s', (expiresIn) => {
    expect(issuedTokensSchema.safeParse({ ...tokens, expiresIn }).success).toBe(false);
  });
});

describe('authResultSchema and authSummarySchema', () => {
  it('pair the tokens with the user, for the gateway', () => {
    expect(authResultSchema.safeParse({ tokens, user }).success).toBe(true);
  });

  it('carry no token in what the browser gets', () => {
    const summary = authSummarySchema.parse({ expiresIn: 900, user, tokens });

    expect(summary).toEqual({ expiresIn: 900, user });
    expect(summary).not.toHaveProperty('tokens');
  });
});
