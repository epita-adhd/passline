import { describe, expect, it } from 'vitest';
import { platformRoleSchema } from './platform-role';

describe('platformRoleSchema', () => {
  it.each(['attendee', 'admin'])('accepts %s', (role) => {
    expect(platformRoleSchema.parse(role)).toBe(role);
  });

  // organizer and door_staff are roles in a tenant, not on the platform
  it.each(['organizer', 'door_staff', 'Admin', '', null, undefined, 1])('rejects %j', (role) => {
    expect(platformRoleSchema.safeParse(role).success).toBe(false);
  });
});
