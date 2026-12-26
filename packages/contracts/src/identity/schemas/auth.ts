import { z } from 'zod';
import { membershipsSchema } from './memberships';
import { platformRoleSchema } from './platform-role';

/**
 * Body of `POST /auth/login`. The email is trimmed and lowercased before it is checked, because
 * the database only holds lowercase emails (`users_email_lowercase`): `Ada@Example.com` signs in
 * as `ada@example.com`. The password is capped so a huge one cannot be used to burn CPU.
 */
export const loginRequestSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(256),
});

export type LoginRequest = z.infer<typeof loginRequestSchema>;

/** Body of the identity service's `POST /auth/refresh` and `POST /auth/logout`. */
export const refreshRequestSchema = z.object({
  refreshToken: z.string().min(1),
});

export type RefreshRequest = z.infer<typeof refreshRequestSchema>;

/**
 * The two tokens, from the identity service to the gateway. They never reach a browser's
 * JavaScript: the gateway puts them in HttpOnly cookies. Lifetimes are in seconds.
 */
export const issuedTokensSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  expiresIn: z.number().int().positive(),
  refreshExpiresIn: z.number().int().positive(),
});

export type IssuedTokens = z.infer<typeof issuedTokensSchema>;

/** Who signed in, as the frontend may know it: the token itself is not readable by scripts. */
export const authUserSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  role: platformRoleSchema,
  memberships: membershipsSchema,
});

export type AuthUser = z.infer<typeof authUserSchema>;

/** What the identity service answers to a login or a refresh. */
export const authResultSchema = z.object({
  tokens: issuedTokensSchema,
  user: authUserSchema,
});

export type AuthResult = z.infer<typeof authResultSchema>;

/** What the gateway answers to a browser after a login or a refresh: no token in it. */
export const authSummarySchema = z.object({
  expiresIn: z.number().int().positive(),
  user: authUserSchema,
});

export type AuthSummary = z.infer<typeof authSummarySchema>;
