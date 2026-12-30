import { readFileSync } from 'node:fs';
import { AuthenticationModule } from '@nestjs/authentication';
import { Module, type DynamicModule } from '@nestjs/common';
import { ACCESS_TOKEN_PUBLIC_KEY, AccessTokenCookieProvider } from './access-token-cookie.provider';

export interface AccessTokenAuthOptions {
  /** The path of the file that holds the public key of the identity service (PEM). */
  publicKeyFile: string;
  /**
   * Whether the base guard of `@nestjs/authentication` is registered globally. Default `true`. A
   * service that registers a guard of its own that extends it (`AccessGuard`) passes `false`, so
   * the base guard does not run as well.
   */
  globalGuard?: boolean;
}

/**
 * For a service that only verifies access tokens. It cannot sign anything:
 * it has the public key of the identity service and nothing else.
 *
 * Every route needs the access token cookie, except the ones marked `@Public()`: a new route is
 * protected until someone makes it public, on purpose. The guard of `@nestjs/authentication` is
 * registered globally, so import this module once, in the root module.
 */
@Module({})
export class AccessTokenAuthModule {
  static forRoot({ publicKeyFile, globalGuard = true }: AccessTokenAuthOptions): DynamicModule {
    const publicKey = readFileSync(publicKeyFile, 'utf8');
    if (!publicKey.includes('BEGIN PUBLIC KEY')) {
      throw new Error(`${publicKeyFile} is not a PEM public key (BEGIN PUBLIC KEY)`);
    }

    return {
      module: AccessTokenAuthModule,
      imports: [AuthenticationModule.forRoot({ globalGuard })],
      providers: [
        { provide: ACCESS_TOKEN_PUBLIC_KEY, useValue: publicKey },
        AccessTokenCookieProvider,
      ],
    };
  }
}
