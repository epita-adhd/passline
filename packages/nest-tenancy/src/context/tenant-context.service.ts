import { ERROR_CODE, TENANT_ID_KEY, type TenantId } from '@epita-adhd/contracts';
import { BadRequestException, Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';

/** The tenant (organization) the current request, job or event is acting in. */
@Injectable()
export class TenantContext {
  constructor(private readonly cls: ClsService) {}

  /** `undefined` for platform-wide requests, e.g. an attendee browsing events. */
  get(): TenantId | undefined {
    return this.cls.isActive() ? this.cls.get<TenantId | undefined>(TENANT_ID_KEY) : undefined;
  }

  /**
   * Runs `work` as this tenant. For code that has no request to read the tenant from,
   * such as an event consumer or a scheduled job.
   */
  run<T>(tenantId: TenantId, work: () => T): T {
    // A nested context inherits the parent's, so the correlation ID is kept
    return this.cls.run(() => {
      this.cls.set(TENANT_ID_KEY, tenantId);
      return work();
    });
  }

  /** For code that only makes sense inside a tenant. */
  require(): TenantId {
    const tenantId = this.get();

    if (!tenantId) {
      throw new BadRequestException({
        message: 'A tenant is required: send the X-Tenant-Id header',
        errorCode: ERROR_CODE.TENANT_REQUIRED,
      });
    }

    return tenantId;
  }
}
