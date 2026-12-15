import { Controller, Get } from '@nestjs/common';
import { ApiExcludeEndpoint } from '@nestjs/swagger';
import { TicketingService } from './ticketing.service';

@Controller()
export class TicketingController {
  constructor(private readonly ticketingService: TicketingService) {}

  @ApiExcludeEndpoint()
  @Get()
  getHello(): string {
    return this.ticketingService.getHello();
  }
}
