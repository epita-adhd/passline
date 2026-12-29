import { z } from 'zod';

/**
 * Payload of `user.registered`: someone created an account. Only what a consumer needs to
 * welcome the user, so no password or hash.
 */
export const userRegisteredPayloadSchema = z.object({
  userId: z.uuid(),
  email: z.email(),
  name: z.string(),
});

export type UserRegisteredPayload = z.infer<typeof userRegisteredPayloadSchema>;
