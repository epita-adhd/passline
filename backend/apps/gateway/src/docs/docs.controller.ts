import { Controller, Get, NotFoundException, Param } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { API_DOCS_JSON_PATH } from '@app/api-docs';
import { ApiRequestService } from '@epita-adhd/nest-transport';
import { SERVICES, serviceUrl } from '../status/services';

/** Hands the Swagger page the documents of the services, which the browser can't reach itself. */
@ApiExcludeController()
@Controller('docs/services')
export class DocsController {
  constructor(private readonly apiRequest: ApiRequestService) {}

  @Get(':name')
  getServiceDocs(@Param('name') name: string): Promise<unknown> {
    const service = SERVICES.find((known) => known === name);

    if (!service) throw new NotFoundException();

    return this.apiRequest.get(`${serviceUrl(service)}/${API_DOCS_JSON_PATH}`);
  }
}
