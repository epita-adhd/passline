import { describe, expect, it } from 'vitest';
import { tenantRoleSchema } from './tenant-role';

describe('tenantRoleSchema', () => {
  it.each(['organizer', 'door_staff'])('accepts %s', (role) => {
    expect(tenantRoleSchema.parse(role)).toBe(role);
  });

  // attendee and admin are platform roles, not roles in a tenant
  it.each(['attendee', 'admin', 'door-staff', 'Organizer', '', null, undefined, 1])(
    'rejects %j',
    (role) => {
      expect(tenantRoleSchema.safeParse(role).success).toBe(false);
    }
  );
});
