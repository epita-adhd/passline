import {
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_COOKIE,
  ACCESS_TOKEN_ISSUER,
  ACCESS_TOKEN_TYPE,
  accessTokenClaimsSchema,
  type AccessTokenClaims,
} from '@epita-adhd/contracts';
import {
  AuthenticationProvider,
  AuthenticationRegistry,
  JwtVerifier,
} from '@nestjs/authentication';
import { Inject, Injectable, type ExecutionContext } from '@nestjs/common';
import { readCookie } from '../cookies/cookies';
import { invalidToken } from '../errors';
import type { AuthenticatedPrincipal } from './principal';

/** The public key tokens are verified with, as PEM text. */
export const ACCESS_TOKEN_PUBLIC_KEY = Symbol('ACCESS_TOKEN_PUBLIC_KEY');

/** Authenticates a request by the access token in its HttpOnly cookie. */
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
      throw invalidToken();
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
