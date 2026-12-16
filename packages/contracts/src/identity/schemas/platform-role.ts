import { z } from 'zod';

/**
 * What a user is on the whole platform, outside any tenant.
 *
 * - `attendee`: buys and holds tickets. This is the default.
 * - `admin`: manages users and roles.
 */
export const platformRoleSchema = z.enum(['attendee', 'admin']);

export type PlatformRole = z.infer<typeof platformRoleSchema>;
