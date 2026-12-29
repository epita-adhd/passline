import {
  authResultSchema,
  ERROR_CODE,
  loginRequestSchema,
  registeredUserSchema,
  registerRequestSchema,
  type AuthSummary,
  type LoginRequest,
  type RefreshRequest,
  type RegisteredUser,
  type RegisterRequest,
} from '@epita-adhd/contracts';
import {
  clearAuthCookies,
  Public,
  readRefreshToken,
  setAuthCookies,
  type AuthCookieOptions,
} from '@epita-adhd/nest-auth';
import { ApiRequestService } from '@epita-adhd/nest-transport';
import {
  Body,
  Controller,
  HttpCode,
  HttpException,
  Inject,
  Post,
  Req,
  Res,
  StandardSchemaValidationPipe,
  UnauthorizedException,
  UsePipes,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { serviceUrl } from '../status/services';
import { AUTH_COOKIE_OPTIONS } from './auth.tokens';

const identityAuthUrl = (route: 'register' | 'login' | 'refresh' | 'logout') =>
  `${serviceUrl('identity')}/auth/${route}`;

@ApiTags('auth')
@UsePipes(new StandardSchemaValidationPipe())
@Controller('auth')
export class AuthController {
  constructor(
    private readonly api: ApiRequestService,
    @Inject(AUTH_COOKIE_OPTIONS) private readonly cookies: AuthCookieOptions
  ) {}

  @ApiOperation({ summary: 'Create an account. Does not sign in: call login next.' })
  @Public()
  @Post('register')
  @HttpCode(201)
  async register(
    @Body({ schema: registerRequestSchema }) body: RegisterRequest
  ): Promise<RegisteredUser> {
    const answer = await this.api.post<unknown>(identityAuthUrl('register'), body);
    // Parsed, so only what the contract names reaches the browser
    return registeredUserSchema.parse(answer);
  }

  @ApiOperation({ summary: 'Sign in. Sets the access token and refresh token cookies.' })
  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body({ schema: loginRequestSchema }) body: LoginRequest,
    @Res({ passthrough: true }) response: Response
  ): Promise<AuthSummary> {
    return this.startSession('login', body, response);
  }

  @ApiOperation({ summary: 'Renew both cookies from the refresh token cookie.' })
  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response
  ): Promise<AuthSummary> {
    const refreshToken = this.requireRefreshToken(request);

    try {
      return await this.startSession('refresh', { refreshToken }, response);
    } catch (error) {
      // A token identity refuses (spent, revoked, expired) is dead: stop the browser sending it
      if (error instanceof HttpException && error.getStatus() === 401) {
        clearAuthCookies(response, this.cookies);
      }
      throw error;
    }
  }

  @ApiOperation({ summary: 'Sign out: revoke the session and clear both cookies.' })
  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response
  ): Promise<void> {
    const refreshToken = readRefreshToken(request);

    // The cookies go whatever identity answers, so the browser is signed out of this device
    clearAuthCookies(response, this.cookies);
    if (refreshToken) {
      const body: RefreshRequest = { refreshToken };
      await this.api.post(identityAuthUrl('logout'), body);
    }
  }

  private requireRefreshToken(request: Request): string {
    const refreshToken = readRefreshToken(request);
    if (!refreshToken) {
      throw new UnauthorizedException({
        message: 'There is no refresh token: sign in again',
        errorCode: ERROR_CODE.MISSING_REFRESH_TOKEN,
      });
    }
    return refreshToken;
  }

  /**
   * Has identity sign the user in or renew the session. What the browser gets: the cookies are
   * set here, and the tokens stay out of the body.
   */
  private async startSession(
    route: 'login' | 'refresh',
    body: LoginRequest | RefreshRequest,
    response: Response
  ): Promise<AuthSummary> {
    const answer = await this.api.post<unknown>(identityAuthUrl(route), body);
    const { tokens, user } = authResultSchema.parse(answer);
    setAuthCookies(response, tokens, this.cookies);
    return { expiresIn: tokens.expiresIn, user };
  }
}
