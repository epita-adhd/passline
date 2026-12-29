import { Public } from '@epita-adhd/nest-auth';
import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { StatusService } from './status.service';
import type { StatusResponse } from './status.types';

@Controller('status')
export class StatusController {
  constructor(private readonly statusService: StatusService) {}

  /** Which downstream services are up. Always answers 200: it reports state, it isn't a probe. */
  @Public()
  @ApiOperation({ summary: 'Which services are up' })
  @ApiOkResponse({
    schema: {
      type: 'object',
      required: ['status', 'services'],
      properties: {
        status: { type: 'string', enum: ['ok', 'degraded'] },
        services: {
          type: 'object',
          additionalProperties: { type: 'string', enum: ['up', 'down'] },
          example: { identity: 'up', catalog: 'down' },
        },
      },
    },
  })
  @Get()
  getStatus(): Promise<StatusResponse> {
    return this.statusService.getStatus();
  }
}
