import { Controller, Get } from '@nestjs/common';
import { ApiExcludeEndpoint } from '@nestjs/swagger';
import { BookingService } from './booking.service';

@Controller()
export class BookingController {
  constructor(private readonly bookingService: BookingService) {}

  @ApiExcludeEndpoint()
  @Get()
  getHello(): string {
    return this.bookingService.getHello();
  }
}
