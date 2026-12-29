import { AuthenticationModule } from '@nestjs/authentication';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PasswordModule } from '../password/password.module';
import { MembershipEntity } from '../users/entities/membership.entity';
import { UserEntity } from '../users/entities/user.entity';
import { UsersModule } from '../users/users.module';
import { authenticationOptions } from './auth.config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { TypeOrmRefreshTokenStore } from './typeorm-refresh-token.store';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserEntity, MembershipEntity]),
    PasswordModule,
    UsersModule,
    AuthenticationModule.forRootAsync({
      globalGuard: false,
      useFactory: () => authenticationOptions(),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, TypeOrmRefreshTokenStore],
})
export class AuthModule {}
