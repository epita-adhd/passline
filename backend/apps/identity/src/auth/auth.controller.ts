import {
  loginRequestSchema,
  refreshRequestSchema,
  registerRequestSchema,
  type AuthResult,
  type LoginRequest,
  type RefreshRequest,
  type RegisteredUser,
  type RegisterRequest,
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
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';

@ApiExcludeController()
@UsePipes(new StandardSchemaValidationPipe())
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly users: UsersService
  ) {}

  @Post('register')
  @HttpCode(201)
  register(
    @Body({ schema: registerRequestSchema }) body: RegisterRequest
  ): Promise<RegisteredUser> {
    return this.users.register(body);
  }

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
