import { Controller, Get } from '@nestjs/common';
import { ApiExcludeEndpoint } from '@nestjs/swagger';
import { IdentityService } from './identity.service';

@Controller()
export class IdentityController {
  constructor(private readonly identityService: IdentityService) {}

  @ApiExcludeEndpoint()
  @Get()
  getHello(): string {
    return this.identityService.getHello();
  }
}
