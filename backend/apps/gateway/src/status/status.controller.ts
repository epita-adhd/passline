import { Controller, Get } from '@nestjs/common';
import { StatusService } from './status.service';
import type { StatusResponse } from './status.types';

@Controller('status')
export class StatusController {
  constructor(private readonly statusService: StatusService) {}

  /** Which downstream services are up. Always answers 200: it reports state, it isn't a probe. */
  @Get()
  getStatus(): Promise<StatusResponse> {
    return this.statusService.getStatus();
  }
}
