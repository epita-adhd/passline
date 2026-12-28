import { ERROR_CODE, TENANT_ID_HEADER, TENANT_ID_KEY, tenantIdSchema } from '@epita-adhd/contracts';
import { BadRequestException, Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { ClsService } from 'nestjs-cls';

/**
 * Stores the tenant named in the X-Tenant-Id header for as long as the request is
 * being handled, so that any code can read it through `TenantContext`.
 *
 * This middleware only checks that the header is a UUID. The services trust the header
 * because the gateway sets it, after checking that the caller has a membership in that
 * tenant and that the tenant is active (ADR 0003). Until the gateway does that, the header
 * is only a claim.
 */
@Injectable()
export class TenantContextMiddleware implements NestMiddleware {
  constructor(private readonly cls: ClsService) {}

  use(request: Request, _response: Response, next: NextFunction) {
    // Node lowercases the names of incoming headers
    const received = request.headers[TENANT_ID_HEADER.toLowerCase()];

    if (received === undefined) {
      return next();
    }

    // The header comes from outside, so anything that isn't a UUID never gets further
    const result = tenantIdSchema.safeParse(received);

    if (!result.success) {
      throw new BadRequestException({
        message: `${TENANT_ID_HEADER} must be a UUID`,
        errorCode: ERROR_CODE.INVALID_TENANT_ID,
      });
    }

    // Its own context (a copy of the parent's, if any), so this works whatever the order of the modules
    this.cls.run(() => {
      this.cls.set(TENANT_ID_KEY, result.data);
      next();
    });
  }
}
