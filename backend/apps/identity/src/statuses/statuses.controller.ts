import {
  statusLookupQuerySchema,
  type StatusLookupQuery,
  type StatusLookupResult,
} from '@epita-adhd/contracts';
import { Controller, Get, Query, StandardSchemaValidationPipe, UsePipes } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { StatusesService } from './statuses.service';

@ApiExcludeController()
@UsePipes(new StandardSchemaValidationPipe())
@Controller('statuses')
export class StatusesController {
  constructor(private readonly statuses: StatusesService) {}

  @Get()
  lookup(
    @Query({ schema: statusLookupQuerySchema }) query: StatusLookupQuery
  ): Promise<StatusLookupResult> {
    return this.statuses.lookup(query);
  }
}
