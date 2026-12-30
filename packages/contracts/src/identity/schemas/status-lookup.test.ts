import { describe, expect, it } from 'vitest';
import { statusLookupQuerySchema, statusLookupResultSchema } from './status-lookup';

const USER_ID = '2f1c1d0e-8c7b-4a56-9d3e-1b2a3c4d5e6f';
const TENANT_ID = '9a8b7c6d-5e4f-4321-8abc-0d1e2f3a4b5c';

describe('statusLookupQuerySchema', () => {
  it('accepts a user alone, for a request that acts for no tenant', () => {
    expect(statusLookupQuerySchema.parse({ userId: USER_ID })).toEqual({ userId: USER_ID });
  });

  it('accepts a user and the tenant the request names', () => {
    expect(statusLookupQuerySchema.parse({ userId: USER_ID, tenantId: TENANT_ID })).toEqual({
      userId: USER_ID,
      tenantId: TENANT_ID,
    });
  });

  it.each([
    ['no user', {}],
    ['a user that is not a UUID', { userId: 'ali' }],
    ['a tenant that is not a UUID', { userId: USER_ID, tenantId: 'live-nation' }],
    ['an empty tenant', { userId: USER_ID, tenantId: '' }],
  ])('rejects %s', (_name, query) => {
    expect(statusLookupQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe('statusLookupResultSchema', () => {
  it('accepts the status of a user alone', () => {
    expect(statusLookupResultSchema.parse({ user: 'active' })).toEqual({ user: 'active' });
  });

  it.each([
    ['active', 'active'],
    ['suspended', 'frozen'],
    ['active', 'disabled'],
  ])('accepts a %s user with a %s tenant', (user, tenant) => {
    expect(statusLookupResultSchema.parse({ user, tenant })).toEqual({ user, tenant });
  });

  it.each([
    ['no user', { tenant: 'active' }],
    ['a user status that does not exist', { user: 'frozen' }],
    ['a tenant status that does not exist', { user: 'active', tenant: 'suspended' }],
  ])('rejects %s', (_name, result) => {
    expect(statusLookupResultSchema.safeParse(result).success).toBe(false);
  });
});
