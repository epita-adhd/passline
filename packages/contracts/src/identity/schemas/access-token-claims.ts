import { z } from 'zod';
import { membershipsSchema } from './memberships';
import { platformRoleSchema } from './platform-role';

/** `iss` of every access token: only the identity service signs them. */
export const ACCESS_TOKEN_ISSUER = 'passline-identity';

/** `aud` of every access token: the platform's API, reached through the gateway. */
export const ACCESS_TOKEN_AUDIENCE = 'passline';

/** `typ` header of an access token (RFC 9068), so another kind of JWT is never taken for one. */
export const ACCESS_TOKEN_TYPE = 'at+jwt';

/** Name of the HttpOnly cookie that carries the access token. */
export const ACCESS_TOKEN_COOKIE = 'access_token';

/** Name of the HttpOnly cookie that carries the refresh token. */
export const REFRESH_TOKEN_COOKIE = 'refresh_token';

/**
 * What the gateway learns from a verified access token, with no database call.
 *
 * `memberships` is a map from tenant to the user's role in it, not a list. Once encoded in the
 * token a membership takes about 70 characters in a map and 96 in a list, and the token travels
 * in a header that nginx limits to 8k: a map fits about 107 memberships (measured, with the
 * other claims and an ES256 signature), a list about 77.
 *
 * Whether a tenant is active is not here: a freeze has to take effect before a token expires.
 * Other claims (`iss`, `aud`, `exp`, `iat`, `jti`, `amr`...) are allowed and ignored.
 */
export const accessTokenClaimsSchema = z.looseObject({
  sub: z.uuid(),
  role: platformRoleSchema,
  memberships: membershipsSchema,
});

export type AccessTokenClaims = z.infer<typeof accessTokenClaimsSchema>;
