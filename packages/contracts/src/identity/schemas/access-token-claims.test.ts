import { describe, expect, it } from 'vitest';
import { accessTokenClaimsSchema } from './access-token-claims';

const USER = '7f0c3c1e-6c1f-4d63-9a43-0f6f3a3b1a11';
const TENANT_A = '0b6f2a9e-6f1c-4a58-8d5b-2f3c9a4d1e01';
const TENANT_B = '9c1d5e2b-3a47-4c8e-b0f6-5d7a8e9f0a12';

describe('accessTokenClaimsSchema', () => {
  it('accepts a user with memberships in several tenants', () => {
    const claims = accessTokenClaimsSchema.parse({
      sub: USER,
      role: 'attendee',
      memberships: { [TENANT_A]: 'organizer', [TENANT_B]: 'door_staff' },
    });

    expect(claims.memberships).toEqual({ [TENANT_A]: 'organizer', [TENANT_B]: 'door_staff' });
  });

  it('accepts a user with no membership', () => {
    expect(
      accessTokenClaimsSchema.safeParse({ sub: USER, role: 'admin', memberships: {} }).success
    ).toBe(true);
  });

  it('keeps the registered claims the signer adds, such as exp and amr', () => {
    const claims = accessTokenClaimsSchema.parse({
      sub: USER,
      role: 'attendee',
      memberships: {},
      exp: 1_800_000_000,
      amr: ['pwd'],
    });

    expect(claims.exp).toBe(1_800_000_000);
  });

  it.each([
    ['no subject', { role: 'attendee', memberships: {} }],
    ['a subject that is not a UUID', { sub: 'me', role: 'attendee', memberships: {} }],
    ['an unknown platform role', { sub: USER, role: 'owner', memberships: {} }],
    ['no memberships', { sub: USER, role: 'attendee' }],
    ['memberships as a list', { sub: USER, role: 'attendee', memberships: [] }],
    [
      'a tenant that is not a UUID',
      { sub: USER, role: 'attendee', memberships: { acme: 'organizer' } },
    ],
    [
      'an unknown tenant role',
      { sub: USER, role: 'attendee', memberships: { [TENANT_A]: 'owner' } },
    ],
  ])('rejects %s', (_name, claims) => {
    expect(accessTokenClaimsSchema.safeParse(claims).success).toBe(false);
  });
});
