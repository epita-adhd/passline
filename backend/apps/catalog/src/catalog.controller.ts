import { Controller, Get } from '@nestjs/common';
import { ApiExcludeEndpoint } from '@nestjs/swagger';
import { CatalogService } from './catalog.service';

@Controller()
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @ApiExcludeEndpoint()
  @Get()
  getHello(): string {
    return this.catalogService.getHello();
  }
}
