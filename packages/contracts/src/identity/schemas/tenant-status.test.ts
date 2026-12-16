import { describe, expect, it } from 'vitest';
import { tenantStatusSchema } from './tenant-status';

describe('tenantStatusSchema', () => {
  it.each(['active', 'frozen', 'disabled'])('accepts %s', (status) => {
    expect(tenantStatusSchema.parse(status)).toBe(status);
  });

  it.each(['archived', 'Active', '', null, undefined, 1])('rejects %j', (status) => {
    expect(tenantStatusSchema.safeParse(status).success).toBe(false);
  });
});
