import {
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_COOKIE,
  ACCESS_TOKEN_ISSUER,
  ACCESS_TOKEN_TYPE,
  accessTokenClaimsSchema,
  type AccessTokenClaims,
} from '@epita-adhd/contracts';
import {
  AuthenticationError,
  AuthenticationProvider,
  AuthenticationRegistry,
  JwtVerifier,
} from '@nestjs/authentication';
import { Inject, Injectable, type ExecutionContext } from '@nestjs/common';
import { readCookie } from './cookies';
import type { AuthenticatedPrincipal } from './principal';

/** The public key tokens are verified with, as PEM text. */
export const ACCESS_TOKEN_PUBLIC_KEY = Symbol('ACCESS_TOKEN_PUBLIC_KEY');

/**
 * Authenticates a request by the access token in its HttpOnly cookie.
 *
 * `JwtBearerProvider` from `@nestjs/authentication` only reads the `Authorization` header and
 * cannot be pointed at a cookie, so this provider does the reading and leaves the checking to
 * its `JwtVerifier`: the signature, `exp`, `iss`, `aud` and the `typ` header. Only ES256 is
 * accepted. Fixing the algorithm is what stops a token that claims HS256 from being checked
 * with the public key as if it were a shared secret.
 *
 * - No access token cookie: `null`, so the guard answers 401 `missing_credentials`.
 * - A token that fails verification, or whose claims are not the ones identity signs: 401.
 */
@Injectable()
export class AccessTokenCookieProvider extends AuthenticationProvider<
  AuthenticatedPrincipal,
  AccessTokenClaims
> {
  private readonly verifier: JwtVerifier;

  constructor(
    @Inject(ACCESS_TOKEN_PUBLIC_KEY) publicKey: string,
    @Inject(AuthenticationRegistry) registry: AuthenticationRegistry
  ) {
    super();
    this.verifier = new JwtVerifier({
      key: publicKey,
      issuer: ACCESS_TOKEN_ISSUER,
      audience: ACCESS_TOKEN_AUDIENCE,
      algorithms: ['ES256'],
      type: ACCESS_TOKEN_TYPE,
    });
    registry.registerProvider(this);
  }

  async authenticate(context: ExecutionContext) {
    const token = readCookie(this.header(context, 'cookie'), ACCESS_TOKEN_COOKIE);
    if (!token) {
      return null;
    }

    // Throws a JwtError, which is an AuthenticationError: a 401
    const verified = await this.verifier.verify(token);

    const claims = accessTokenClaimsSchema.safeParse(verified);
    if (!claims.success) {
      throw new AuthenticationError('The access token has unexpected claims', {
        code: 'invalid_token',
      });
    }

    return {
      user: {
        userId: claims.data.sub,
        platformRole: claims.data.role,
        memberships: claims.data.memberships,
      },
      session: claims.data,
    };
  }
}
