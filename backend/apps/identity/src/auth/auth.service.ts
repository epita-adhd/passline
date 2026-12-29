import {
  REFRESH_TOKEN_TTL_SECONDS,
  type AuthResult,
  type AuthUser,
  type IssuedTokens,
  type LoginRequest,
} from '@epita-adhd/contracts';
import { invalidCredentials } from '@epita-adhd/nest-auth';
import { TokenService } from '@nestjs/authentication';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BcryptPasswordHasher } from '../password/bcrypt-password-hasher';
import { MembershipEntity } from '../users/entities/membership.entity';
import { UserEntity } from '../users/entities/user.entity';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(UserEntity) private readonly users: Repository<UserEntity>,
    @InjectRepository(MembershipEntity) private readonly memberships: Repository<MembershipEntity>,
    private readonly passwordHasher: BcryptPasswordHasher,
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
