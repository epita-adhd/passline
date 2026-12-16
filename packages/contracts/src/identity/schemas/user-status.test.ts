import { describe, expect, it } from 'vitest';
import { userStatusSchema } from './user-status';

describe('userStatusSchema', () => {
  it.each(['active', 'suspended'])('accepts %s', (status) => {
    expect(userStatusSchema.parse(status)).toBe(status);
  });

  it.each(['disabled', 'Active', '', null, undefined, 1])('rejects %j', (status) => {
    expect(userStatusSchema.safeParse(status).success).toBe(false);
  });
});
