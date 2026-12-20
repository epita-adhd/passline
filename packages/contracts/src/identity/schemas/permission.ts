import { z } from 'zod';

/**
 * Everything a user can be allowed to do, written `resource:action`. A route asks for one of
 * these, and a role grants a set of them (`PLATFORM_ROLE_PERMISSIONS` and
 * `TENANT_ROLE_PERMISSIONS` in `role-permissions.ts`).
 *
 * The actions are `view`, `create`, `update` and `delete`, plus `publish` and `cancel` where an
 * ordinary update is not enough: publishing an event needs 2FA, and cancelling an event or a
 * booking triggers refunds and notifications.
 *
 * Only what a person asks for through the API is here. What a service does as part of the
 * workflow of such a request, like telling `notifications` about a new booking, is not a
 * permission.
 *
 * A permission says what kind of thing a user may do. It does not say on which rows: that a
 * booking is the user's own, or an event belongs to their tenant, is checked separately.
 */
export const PERMISSIONS = [
  // catalog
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

  // booking and payments
  'booking:view',
  'booking:create',
  'booking:update',
  'booking:cancel',
  'payment:create',

  // ticketing
  'ticket:view',
  'check_in:view',
  'check_in:create',

  // notifications
  'push_subscription:create',

  // reports
  'report:view',

  // identity
  'user:view',
  'user:update',
  'membership:view',
  'membership:create',
  'membership:update',
  'membership:delete',
  'tenant:view',
  'tenant:create',
  'tenant:update',
  'staff:view',
  'staff:create',
  'staff:update',
  'api_key:view',
  'api_key:create',
  'api_key:delete',
  'two_factor:update',
] as const;

export const permissionSchema = z.enum(PERMISSIONS);

/** A permission such as `booking:view`. */
export type Permission = z.infer<typeof permissionSchema>;
