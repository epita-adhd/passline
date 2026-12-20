import type { Permission } from './permission';
import type { PlatformRole } from './platform-role';
import type { TenantRole } from './tenant-role';
import type { TenantStatus } from './tenant-status';

export const PLATFORM_ROLE_PERMISSIONS = {
  attendee: [
    'event:view',
    'ticket_category:view',
    'booking:view',
    'booking:create',
    'booking:update',
    'booking:cancel',
    'payment:create',
    'ticket:view',
    'push_subscription:create',
  ],
  admin: [
    'user:view',
    'user:update',
    'membership:view',
    'membership:create',
    'membership:update',
    'membership:delete',
    'tenant:view',
    'tenant:create',
    'tenant:update',
  ],
} as const satisfies Record<PlatformRole, readonly Permission[]>;

export const TENANT_ROLE_PERMISSIONS = {
  organizer: [
    'venue:view',
    'venue:create',
    'venue:update',
    'event:view',
    'event:create',
    'event:update',
    'event:publish',
    'event:cancel',
    'ticket_category:view',
    'ticket_category:create',
    'ticket_category:update',
    'booking:view',
    'report:view',
    'staff:view',
    'staff:create',
    'staff:update',
    'api_key:view',
    'api_key:create',
    'api_key:delete',
    'two_factor:update',
  ],
  door_staff: ['ticket:view', 'check_in:view', 'check_in:create'],
} as const satisfies Record<TenantRole, readonly Permission[]>;

const ALLOWED_WHEN_FROZEN: readonly Permission[] = ['check_in:create'];

function tenantStatusAllows(status: TenantStatus, permission: Permission): boolean {
  switch (status) {
    case 'active':
      return true;
    case 'frozen':
      return permission.endsWith(':view') || ALLOWED_WHEN_FROZEN.includes(permission);
    case 'disabled':
      return false;
  }
}

/**
 * Everything a user may do when acting in a tenant: what their platform role allows, plus what
 * their role in that tenant allows. Leave `tenantRole` out for a request that is not in a
 * tenant, or when the user has no role in it.
 *
 * `tenantStatus` limits only what the tenant role grants, and only for requests made as a member
 * of that tenant. The platform role is not affected: a member of a frozen tenant can still buy
 * tickets as an attendee. Hiding a non-active tenant's events from attendees, and refusing new
 * bookings for them, is not a permission: the services check the tenant's status themselves.
 *
 * @example
 * permissionsFor('attendee', 'organizer'); // can buy tickets, and can publish events
 * permissionsFor('attendee', 'organizer', 'frozen'); // can still buy tickets, can no longer publish
 */
export function permissionsFor(
  platformRole: PlatformRole,
  tenantRole?: TenantRole | null,
  tenantStatus: TenantStatus = 'active'
): Permission[] {
  const tenantPermissions = tenantRole
    ? TENANT_ROLE_PERMISSIONS[tenantRole].filter((permission) =>
        tenantStatusAllows(tenantStatus, permission)
      )
    : [];
  const granted: readonly Permission[] = [
    ...PLATFORM_ROLE_PERMISSIONS[platformRole],
    ...tenantPermissions,
  ];
  return [...new Set(granted)];
}
