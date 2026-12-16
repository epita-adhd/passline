import { z } from 'zod';

/**
 * What a user is inside one tenant. The same user can have a different role in each tenant they
 * belong to, and none in the others.
 *
 * - `organizer`: manages the tenant's venues, events and ticket categories, and invites door staff.
 * - `door_staff`: scans tickets at the events they are assigned to.
 */
export const tenantRoleSchema = z.enum(['organizer', 'door_staff']);

export type TenantRole = z.infer<typeof tenantRoleSchema>;
