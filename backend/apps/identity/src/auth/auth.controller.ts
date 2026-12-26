import {
  loginRequestSchema,
  refreshRequestSchema,
  type AuthResult,
  type LoginRequest,
  type RefreshRequest,
} from '@epita-adhd/contracts';
import {
  Body,
  Controller,
  HttpCode,
  Post,
  StandardSchemaValidationPipe,
  UsePipes,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { AuthService } from './auth.service';

/**
 * Sign-in for the gateway. The tokens are in the body because the gateway is the caller: it
 * puts them in HttpOnly cookies, and no browser ever calls these routes. They are not routed
 * from nginx or the gateway to the outside, and are left out of the public documentation.
 */
@ApiExcludeController()
@UsePipes(new StandardSchemaValidationPipe())
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('login')
  @HttpCode(200)
  login(@Body({ schema: loginRequestSchema }) body: LoginRequest): Promise<AuthResult> {
    return this.auth.login(body);
  }

  @Post('refresh')
  @HttpCode(200)
  refresh(@Body({ schema: refreshRequestSchema }) body: RefreshRequest): Promise<AuthResult> {
    return this.auth.refresh(body.refreshToken);
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Body({ schema: refreshRequestSchema }) body: RefreshRequest): Promise<void> {
    await this.auth.logout(body.refreshToken);
  }
}
