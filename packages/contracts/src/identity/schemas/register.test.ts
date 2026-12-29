import { describe, expect, it } from 'vitest';
import { registeredUserSchema, registerRequestSchema } from './register';

const USER = '7f0c3c1e-6c1f-4d63-9a43-0f6f3a3b1a11';

const valid = { email: 'ada@example.com', name: 'Ada Lovelace', password: 'correct horse' };

describe('registerRequestSchema', () => {
  it('accepts an email, a name and a password', () => {
    expect(registerRequestSchema.parse(valid)).toEqual(valid);
  });

  it('trims and lowercases the email, as the database only holds lowercase emails', () => {
    expect(registerRequestSchema.parse({ ...valid, email: '  Ada@Example.COM ' }).email).toBe(
      'ada@example.com'
    );
  });

  it('trims the name', () => {
    expect(registerRequestSchema.parse({ ...valid, name: '  Ada  ' }).name).toBe('Ada');
  });

  it('drops a role or status sent by the client: a sign-up is always an active attendee', () => {
    const parsed = registerRequestSchema.parse({ ...valid, role: 'admin', status: 'active' });
    expect(parsed).toEqual(valid);
  });

  it.each([
    ['a bad email', { ...valid, email: 'ada' }],
    ['no name', { ...valid, name: undefined }],
    ['a blank name', { ...valid, name: '   ' }],
    ['a name longer than 100 characters', { ...valid, name: 'x'.repeat(101) }],
    ['no password', { ...valid, password: undefined }],
    ['a password shorter than 8 characters', { ...valid, password: 'short' }],
    // bcrypt only reads the first 72 bytes: refuse more instead of silently ignoring the rest
    ['a password longer than 72 bytes', { ...valid, password: 'x'.repeat(73) }],
    ['a password of 37 two-byte characters (74 bytes)', { ...valid, password: 'é'.repeat(37) }],
  ])('rejects %s', (_name, body) => {
    expect(registerRequestSchema.safeParse(body).success).toBe(false);
  });

  it('accepts a password of exactly 72 bytes', () => {
    expect(registerRequestSchema.safeParse({ ...valid, password: 'é'.repeat(36) }).success).toBe(
      true
    );
  });
});

describe('registeredUserSchema', () => {
  it('describes the new account without its password hash', () => {
    const user = { id: USER, email: 'ada@example.com', name: 'Ada', role: 'attendee' };
    expect(registeredUserSchema.parse({ ...user, passwordHash: '$2b$12$x' })).toEqual(user);
  });
});
