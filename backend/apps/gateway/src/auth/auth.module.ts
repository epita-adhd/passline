import { ApiRequestModule } from '@epita-adhd/nest-transport';
import { Module } from '@nestjs/common';
import { authCookieOptions } from './auth.config';
import { AuthController } from './auth.controller';
import { AUTH_COOKIE_OPTIONS } from './auth.tokens';

@Module({
  imports: [ApiRequestModule],
  controllers: [AuthController],
  providers: [{ provide: AUTH_COOKIE_OPTIONS, useFactory: () => authCookieOptions() }],
})
export class AuthModule {}
