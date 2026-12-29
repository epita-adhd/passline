import { describe, expect, it } from 'vitest';
import { userRegisteredPayloadSchema } from './user-registered';

const USER = '7f0c3c1e-6c1f-4d63-9a43-0f6f3a3b1a11';

describe('userRegisteredPayloadSchema', () => {
  it('carries what a consumer needs to welcome the user: the ID, the email and the name', () => {
    const payload = { userId: USER, email: 'ada@example.com', name: 'Ada' };
    expect(userRegisteredPayloadSchema.parse(payload)).toEqual(payload);
  });

  it('never lets a password or hash through', () => {
    const parsed = userRegisteredPayloadSchema.parse({
      userId: USER,
      email: 'ada@example.com',
      name: 'Ada',
      passwordHash: '$2b$12$x',
    });
    expect(parsed).not.toHaveProperty('passwordHash');
  });

  it('rejects a userId that is not a UUID', () => {
    expect(
      userRegisteredPayloadSchema.safeParse({ userId: '1', email: 'a@b.co', name: 'Ada' }).success
    ).toBe(false);
  });
});
