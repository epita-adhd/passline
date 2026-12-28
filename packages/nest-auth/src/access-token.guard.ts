import { AuthenticationGuard, AuthenticationRegistry } from '@nestjs/authentication';
import { Inject, Injectable, type ExecutionContext } from '@nestjs/common';
import { HttpAdapterHost, Reflector } from '@nestjs/core';

/** The paths that need no access token. */
const PUBLIC_PATHS: readonly string[] = [
  '/health',
  '/status',
  '/docs',
  '/auth/login',
  '/auth/refresh',
  '/auth/logout',
];

@Injectable()
export class AccessTokenGuard extends AuthenticationGuard {
  constructor(
    @Inject(Reflector) reflector: Reflector,
    @Inject(HttpAdapterHost) adapterHost: HttpAdapterHost,
    @Inject(AuthenticationRegistry) registry: AuthenticationRegistry
  ) {
    super(reflector, adapterHost, registry);
  }

  override canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() === 'http') {
      const request = context.switchToHttp().getRequest<{ path?: string; url?: string }>();
      if (this.isPublic(request.path ?? request.url ?? '')) {
        return Promise.resolve(true);
      }
    }

    return super.canActivate(context);
  }

  private isPublic(requestPath: string): boolean {
    const path = requestPath.split('?')[0]?.replace(/\/+$/, '') ?? '';
    return PUBLIC_PATHS.some(
      (publicPath) => path === publicPath || path.startsWith(`${publicPath}/`)
    );
  }
}
