import {
  IDENTITY_HEADERS,
  PLATFORM_ROLE_HEADER,
  TENANT_ID_HEADER,
  TENANT_ROLE_HEADER,
  USER_ID_HEADER,
} from '@epita-adhd/contracts';
import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import { getResolvedAccess } from './resolved-access';

/**
 * Makes the identity headers of a request the gateway's own (ADR 0003): it removes every one a
 * client sent, then sets the ones `AccessGuard` verified. A service behind the gateway can trust
 * them, because nothing but the gateway can reach it.
 *
 * It runs on every route. A public route has nothing verified, so it ends up with none.
 *
 * An interceptor runs after the middleware and the guards, so until then a client's identity
 * headers are still on the request: nothing before it (middleware, a guard other than
 * `AccessGuard`) may read them, and `request.rawHeaders` is not cleaned. A service that forwards a
 * request must copy `request.headers`, never `rawHeaders`.
 * Register it with `APP_INTERCEPTOR` in the root module, next to `AccessGuard`.
 */
@Injectable()
export class IdentityHeadersInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const request = context.switchToHttp().getRequest<Request>();

    // Node lowercases the names of incoming headers
    for (const header of IDENTITY_HEADERS) {
      delete request.headers[header.toLowerCase()];
    }

    const access = getResolvedAccess(request);

    if (access) {
      request.headers[USER_ID_HEADER.toLowerCase()] = access.userId;
      request.headers[PLATFORM_ROLE_HEADER.toLowerCase()] = access.platformRole;

      if (access.tenantId) {
        request.headers[TENANT_ID_HEADER.toLowerCase()] = access.tenantId;
      }

      if (access.tenantRole) {
        request.headers[TENANT_ROLE_HEADER.toLowerCase()] = access.tenantRole;
      }
    }

    return next.handle();
  }
}
