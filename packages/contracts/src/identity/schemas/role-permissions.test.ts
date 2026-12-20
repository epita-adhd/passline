import { describe, expect, it } from 'vitest';
import { PERMISSIONS, type Permission } from './permission';
import { platformRoleSchema } from './platform-role';
import {
  PLATFORM_ROLE_PERMISSIONS,
  permissionsFor,
  TENANT_ROLE_PERMISSIONS,
} from './role-permissions';
import { tenantRoleSchema } from './tenant-role';

/** What each platform and tenant role must be able to do, and must not, from the product stories. */
describe('what each role is allowed to do', () => {
  describe('attendee (A1-A7)', () => {
    const attendee = PLATFORM_ROLE_PERMISSIONS.attendee;

    it.each<Permission>([
      'event:view', // A1, A2
      'ticket_category:view', // A2
      'booking:create', // A3
      'booking:update', // A3
      'payment:create', // A4
      'ticket:view', // A5
      'push_subscription:create', // A6
      'booking:cancel', // A7
    ])('can %s', (permission) => {
      expect(attendee).toContain(permission);
    });

    it.each<Permission>([
      'event:create',
      'event:update',
      'event:publish',
      'venue:create',
      'check_in:create',
      'report:view',
      'user:view',
      'user:update',
    ])('cannot %s', (permission) => {
      expect(attendee).not.toContain(permission);
    });
  });

  describe('organizer (O1-O7)', () => {
    const organizer = TENANT_ROLE_PERMISSIONS.organizer;

    it.each<Permission>([
      'venue:create', // O1
      'event:create', // O1
      'ticket_category:create', // O1
      'event:publish', // O1
      'event:update', // O2
      'event:cancel', // O3
      'two_factor:update', // O4
      'report:view', // O5
      'staff:create', // O6, invite
      'staff:update', // O6, assign to events
      'api_key:create', // O7
    ])('can %s', (permission) => {
      expect(organizer).toContain(permission);
    });

    it('can view bookings, but not create or change them', () => {
      expect(organizer).toContain('booking:view');
      expect(organizer).not.toContain('booking:create');
      expect(organizer).not.toContain('booking:update');
      expect(organizer).not.toContain('booking:cancel');
    });

    it.each<Permission>(['check_in:create', 'user:update', 'membership:create', 'tenant:update'])(
      'cannot %s',
      (permission) => {
        expect(organizer).not.toContain(permission);
      }
    );
  });

  describe('door staff (S1-S3)', () => {
    const doorStaff = TENANT_ROLE_PERMISSIONS.door_staff;

    it.each<Permission>([
      'check_in:create', // S1, S2: scan, and sync scans
      'ticket:view', // S2: the list of valid tickets for offline scanning
      'check_in:view', // S3: conflicts after a sync
    ])('can %s', (permission) => {
      expect(doorStaff).toContain(permission);
    });

    it.each<Permission>([
      'event:create',
      'event:update',
      'event:publish',
      'booking:view',
      'report:view',
      'staff:create',
      'api_key:create',
    ])('cannot %s', (permission) => {
      expect(doorStaff).not.toContain(permission);
    });
  });

  describe('admin (D1)', () => {
    const admin = PLATFORM_ROLE_PERMISSIONS.admin;

    it.each<Permission>([
      'user:view',
      'user:update', // suspend accounts
      'membership:view',
      'membership:create', // manage roles
      'membership:update',
      'membership:delete',
      'tenant:create', // create a tenant together with its first organizer
      'tenant:update', // freeze, disable or reactivate a tenant
    ])('can %s', (permission) => {
      expect(admin).toContain(permission);
    });

    it('is the only role that can create a tenant', () => {
      expect(PLATFORM_ROLE_PERMISSIONS.attendee).not.toContain('tenant:create');
      expect(TENANT_ROLE_PERMISSIONS.organizer).not.toContain('tenant:create');
      expect(TENANT_ROLE_PERMISSIONS.door_staff).not.toContain('tenant:create');
    });

    it.each<Permission>(['event:publish', 'check_in:create', 'booking:create', 'payment:create'])(
      'cannot %s',
      (permission) => {
        expect(admin).not.toContain(permission);
      }
    );
  });
});

describe('permissionsFor', () => {
  it('gives a plain attendee the attendee permissions and nothing from a tenant', () => {
    const permissions = permissionsFor('attendee');

    expect(permissions).toContain('booking:create');
    expect(permissions).not.toContain('event:publish');
    expect(permissions).not.toContain('check_in:create');
  });

  it('adds the role in the tenant to the platform role', () => {
    const permissions = permissionsFor('attendee', 'organizer');

    // an organizer is still an attendee: they can buy tickets for other organizers' events
    expect(permissions).toContain('booking:create');
    expect(permissions).toContain('event:publish');
    expect(permissions).not.toContain('check_in:create');
  });

  it('lists a permission once when both roles grant it', () => {
    const permissions = permissionsFor('attendee', 'door_staff');

    expect(permissions.filter((permission) => permission === 'ticket:view')).toHaveLength(1);
  });

  it('treats no tenant role and a null one the same', () => {
    expect(permissionsFor('admin', null)).toEqual(permissionsFor('admin'));
  });
});

describe('permissionsFor in a tenant that is not active', () => {
  it('is the same as without a status when the tenant is active', () => {
    expect(permissionsFor('attendee', 'organizer', 'active')).toEqual(
      permissionsFor('attendee', 'organizer')
    );
  });

  describe('frozen', () => {
    it('lets an organizer view but not change anything in the tenant', () => {
      const permissions = permissionsFor('attendee', 'organizer', 'frozen');

      expect(permissions).toContain('venue:view');
      expect(permissions).toContain('report:view');
      expect(permissions).toContain('staff:view');
      expect(permissions).not.toContain('event:create');
      expect(permissions).not.toContain('event:publish');
      expect(permissions).not.toContain('event:cancel');
      expect(permissions).not.toContain('staff:create');
      expect(permissions).not.toContain('api_key:create');
      expect(permissions).not.toContain('two_factor:update');
    });

    it('lets door staff keep scanning the tickets already sold', () => {
      const permissions = permissionsFor('attendee', 'door_staff', 'frozen');

      expect(permissions).toContain('check_in:create');
      expect(permissions).toContain('check_in:view');
      expect(permissions).toContain('ticket:view');
    });

    it('allows no write other than scanning from a tenant role', () => {
      for (const role of tenantRoleSchema.options) {
        const fromPlatformRole = new Set<Permission>(PLATFORM_ROLE_PERMISSIONS.attendee);
        const fromTenantRole = permissionsFor('attendee', role, 'frozen').filter(
          (permission) => !fromPlatformRole.has(permission)
        );

        for (const permission of fromTenantRole) {
          expect(permission.endsWith(':view') || permission === 'check_in:create').toBe(true);
        }
      }
    });
  });

  describe('disabled', () => {
    it('gives a tenant role nothing, so a member only keeps their platform role', () => {
      for (const role of tenantRoleSchema.options) {
        expect(permissionsFor('attendee', role, 'disabled')).toEqual(permissionsFor('attendee'));
      }
    });
  });

  it.each(['frozen', 'disabled'] as const)(
    'does not take the platform role away from a member of a %s tenant',
    (status) => {
      const permissions = permissionsFor('attendee', 'organizer', status);

      // they can still buy tickets for other tenants' events
      expect(permissions).toContain('booking:create');
      expect(permissions).toContain('payment:create');
    }
  );

  it('does not touch an admin, who acts on no tenant', () => {
    expect(permissionsFor('admin', null, 'frozen')).toEqual(permissionsFor('admin'));
  });
});

describe('the role to permission tables', () => {
  const everyRoleList = [
    ...Object.values(PLATFORM_ROLE_PERMISSIONS),
    ...Object.values(TENANT_ROLE_PERMISSIONS),
  ];

  it('has an entry for every platform role and every tenant role', () => {
    expect(new Set(Object.keys(PLATFORM_ROLE_PERMISSIONS))).toEqual(
      new Set(platformRoleSchema.options)
    );
    expect(new Set(Object.keys(TENANT_ROLE_PERMISSIONS))).toEqual(
      new Set(tenantRoleSchema.options)
    );
  });

  it('lists no permission twice in a role', () => {
    for (const permissions of everyRoleList) {
      expect(new Set(permissions).size).toBe(permissions.length);
    }
  });

  it('grants every permission to at least one role, so none is dead', () => {
    const granted = new Set(everyRoleList.flat());

    expect(PERMISSIONS.filter((permission) => !granted.has(permission))).toEqual([]);
  });
});
