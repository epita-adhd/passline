import {
  ERROR_CODE,
  statusLookupResultSchema,
  type StatusLookupQuery,
  type StatusLookupResult,
} from '@epita-adhd/contracts';
import { ApiRequestService } from '@epita-adhd/nest-transport';
import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';

export const IDENTITY_URL = Symbol('IDENTITY_URL');

@Injectable()
export class StatusClient {
  constructor(
    @Inject(ApiRequestService) private readonly apiRequest: ApiRequestService,
    @Inject(IDENTITY_URL) private readonly identityUrl: string
  ) {}

  async lookup({ userId, tenantId }: StatusLookupQuery): Promise<StatusLookupResult> {
    const query = new URLSearchParams({ userId });

    if (tenantId) {
      query.set('tenantId', tenantId);
    }

    const answer = await this.apiRequest.get<unknown>(
      `${this.identityUrl}/statuses?${query.toString()}`
    );
    const parsed = statusLookupResultSchema.safeParse(answer);

    // An answer with no status for the tenant that was asked about is as bad as no answer: the
    // caller would read the missing status as "nothing to refuse"
    if (!parsed.success || (tenantId && !parsed.data.tenant)) {
      throw new ServiceUnavailableException({
        message: 'Identity answered with something that is not a status',
        errorCode: ERROR_CODE.SERVICE_UNAVAILABLE,
      });
    }

    return parsed.data;
  }
}
