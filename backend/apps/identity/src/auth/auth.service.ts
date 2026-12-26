import type { AuthResult, AuthUser, IssuedTokens, LoginRequest } from '@epita-adhd/contracts';
import { AuthenticationError, PasswordHasher, TokenService } from '@nestjs/authentication';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { MembershipEntity } from '../users/entities/membership.entity';
import { UserEntity } from '../users/entities/user.entity';
import { REFRESH_TOKEN_TTL_SECONDS } from './auth.config';

/** The one answer to a wrong email, a wrong password and a suspended account: they must look alike. */
const invalidCredentials = () =>
  new AuthenticationError('Invalid email or password', { code: 'invalid_credentials' });

/**
 * Signs users in and issues their tokens. The tokens go to the gateway, which keeps them in
 * HttpOnly cookies: nothing here knows about cookies.
 */
@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(UserEntity) private readonly users: Repository<UserEntity>,
    @InjectRepository(MembershipEntity) private readonly memberships: Repository<MembershipEntity>,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokens: TokenService
  ) {}

  async login({ email, password }: LoginRequest): Promise<AuthResult> {
    const user = await this.users.findOneBy({ email });

    // Verified even when there is no user, so an unknown email takes as long as a wrong password
    const valid = await this.passwordHasher.verify(password, user?.passwordHash);
    if (!user || !valid || user.status !== 'active') {
      throw invalidCredentials();
    }

    const authUser = await this.describe(user);
    const issued = await this.tokens.issue(user.id, {
      method: 'password',
      claims: this.claims(authUser),
    });

    return { tokens: this.toIssuedTokens(issued), user: authUser };
  }

  /**
   * Swaps a refresh token for a new pair. The role and the memberships are read again, so a
   * membership removed since the last token is gone from the new one: the memberships of a
   * token are only as old as the access token lifetime.
   */
  async refresh(refreshToken: string): Promise<AuthResult> {
    let authUser: AuthUser | undefined;

    const issued = await this.tokens.refresh(refreshToken, {
      claims: async (_current, userId) => {
        const user = await this.users.findOneBy({ id: userId });
        // A mapper that throws refuses the refresh without spending the token
        if (!user || user.status !== 'active') {
          throw invalidCredentials();
        }
        authUser = await this.describe(user);
        return this.claims(authUser);
      },
    });

    if (!authUser) {
      // `refresh` always runs the mapper before it answers
      throw invalidCredentials();
    }
    return { tokens: this.toIssuedTokens(issued), user: authUser };
  }

  /** Ends the session of the device that holds this refresh token. An unknown token is not an error. */
  async logout(refreshToken: string): Promise<void> {
    await this.tokens.revoke(refreshToken);
  }

  private async describe(user: UserEntity): Promise<AuthUser> {
    const memberships = await this.memberships.findBy({ userId: user.id });
    return {
      id: user.id,
      name: user.name,
      role: user.role,
      memberships: Object.fromEntries(memberships.map(({ tenantId, role }) => [tenantId, role])),
    };
  }

  /** The claims of the access token: the same ones `accessTokenClaimsSchema` reads. */
  private claims(user: AuthUser): Record<string, unknown> {
    return { role: user.role, memberships: user.memberships };
  }

  private toIssuedTokens(
    issued: Pick<IssuedTokens, 'accessToken' | 'refreshToken' | 'expiresIn'>
  ): IssuedTokens {
    const { accessToken, refreshToken, expiresIn } = issued;
    return { accessToken, refreshToken, expiresIn, refreshExpiresIn: REFRESH_TOKEN_TTL_SECONDS };
  }
}
