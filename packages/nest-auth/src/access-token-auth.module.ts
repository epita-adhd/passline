import { readFileSync } from 'node:fs';
import { AuthenticationModule } from '@nestjs/authentication';
import { Module, type DynamicModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ACCESS_TOKEN_PUBLIC_KEY, AccessTokenCookieProvider } from './access-token-cookie.provider';
import { AccessTokenGuard } from './access-token.guard';

export interface AccessTokenAuthOptions {
  /** The path of the file that holds the public key of the identity service (PEM). */
  publicKeyFile: string;
}

/**
 * For a service that only verifies access tokens, such as the gateway. It cannot sign anything:
 * it has the public key of the identity service and nothing else.
 *
 * Every route needs the access token cookie, except the public paths (see `AccessTokenGuard`).
 * It registers the guard globally, so import it once, in the root module.
 */
@Module({})
export class AccessTokenAuthModule {
  static forRoot({ publicKeyFile }: AccessTokenAuthOptions): DynamicModule {
    const publicKey = readFileSync(publicKeyFile, 'utf8');
    if (!publicKey.includes('BEGIN PUBLIC KEY')) {
      throw new Error(`${publicKeyFile} is not a PEM public key (BEGIN PUBLIC KEY)`);
    }

    return {
      module: AccessTokenAuthModule,
      imports: [
        // No sign-in here, so no refresh tokens and no store. The guard is ours, not the module's
        AuthenticationModule.forRoot({ globalGuard: false }),
      ],
      providers: [
        { provide: ACCESS_TOKEN_PUBLIC_KEY, useValue: publicKey },
        AccessTokenCookieProvider,
        { provide: APP_GUARD, useClass: AccessTokenGuard },
      ],
    };
  }
}
