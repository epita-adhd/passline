import { Module } from '@nestjs/common';
import { ApiRequestService } from './api-request.service';

/**
 * Import in any module that needs to call another service.
 * The root module must also import CorrelationModule (from nest-observability).
 */
@Module({
  providers: [ApiRequestService],
  exports: [ApiRequestService],
})
export class ApiRequestModule {}
