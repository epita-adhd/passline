import { AuthenticationModule } from '@nestjs/authentication';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MembershipEntity } from '../users/entities/membership.entity';
import { UserEntity } from '../users/entities/user.entity';
import { authenticationOptions } from './auth.config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { TypeOrmRefreshTokenStore } from './typeorm-refresh-token.store';

/**
 * Identity is the only service that signs access tokens: it holds the private key. It does not
 * check tokens on its own routes (`globalGuard: false`), since only the gateway is reachable
 * from outside and it checks them there.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([UserEntity, MembershipEntity]),
    AuthenticationModule.forRootAsync({
      globalGuard: false,
      useFactory: () => authenticationOptions(),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, TypeOrmRefreshTokenStore],
})
export class AuthModule {}
