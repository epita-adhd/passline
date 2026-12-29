import { z } from 'zod';
import { platformRoleSchema } from './platform-role';

/** bcrypt reads the first 72 bytes of a password and ignores the rest. */
const PASSWORD_MAX_BYTES = 72;

/**
 * Body of `POST /auth/register`. There is no role or status: a sign-up is always an active
 * attendee, so anything else the client sends is dropped.
 */
export const registerRequestSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  name: z.string().trim().min(1).max(100),
  password: z
    .string()
    .min(8)
    .refine((password) => new TextEncoder().encode(password).length <= PASSWORD_MAX_BYTES, {
      message: `Password must be at most ${PASSWORD_MAX_BYTES} bytes`,
    }),
});

export type RegisterRequest = z.infer<typeof registerRequestSchema>;

/** What the identity service answers to a sign-up. No tokens: the user signs in afterwards. */
export const registeredUserSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  name: z.string(),
  role: platformRoleSchema,
});

export type RegisteredUser = z.infer<typeof registeredUserSchema>;
