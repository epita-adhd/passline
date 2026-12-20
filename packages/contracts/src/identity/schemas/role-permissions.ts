import type { Permission } from './permission';
import type { PlatformRole } from './platform-role';
import type { TenantRole } from './tenant-role';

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

/**
 * Everything a user may do when acting in a tenant: what their platform role allows, plus what
 * their role in that tenant allows. Leave `tenantRole` out for a request that is not in a
 * tenant, or when the user has no role in it.
 *
 * @example
 * permissionsFor('attendee', 'organizer'); // can buy tickets, and can publish events
 */
export function permissionsFor(
  platformRole: PlatformRole,
  tenantRole?: TenantRole | null
): Permission[] {
  const granted: readonly Permission[] = [
    ...PLATFORM_ROLE_PERMISSIONS[platformRole],
    ...(tenantRole ? TENANT_ROLE_PERMISSIONS[tenantRole] : []),
  ];
  return [...new Set(granted)];
}
