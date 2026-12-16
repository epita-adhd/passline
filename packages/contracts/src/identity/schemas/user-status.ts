import { z } from 'zod';

/**
 * Whether a user account can be used.
 *
 * - `active`: works normally. This is the default.
 * - `suspended`: blocked by an admin.
 */
export const userStatusSchema = z.enum(['active', 'suspended']);

export type UserStatus = z.infer<typeof userStatusSchema>;
