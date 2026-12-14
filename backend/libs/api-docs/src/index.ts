import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { SwaggerCustomOptions } from '@nestjs/swagger';

/** Where every service serves its OpenAPI document. */
export const API_DOCS_JSON_PATH = 'docs/json';

/**
 * Serves the OpenAPI document of a service at /docs/json.
 * The gateway passes `ui: true` to also get the Swagger page, at /docs.
 * Call it before `app.listen`.
 */
export function setupApiDocs(
  app: INestApplication,
  service: string,
  options: SwaggerCustomOptions = {}
): void {
  const config = new DocumentBuilder()
    .setTitle(`Passline ${service}`)
    // nginx serves the gateway under /api
    .addServer('/api')
    .addGlobalResponse({
      status: 'default',
      description: 'Any error (Problem Details, RFC 9457)',
      content: {
        'application/problem+json': {
          schema: {
            type: 'object',
            required: ['type', 'title', 'status', 'detail', 'instance', 'correlationId'],
            properties: {
              type: { type: 'string', example: 'about:blank' },
              title: { type: 'string', example: 'Not Found' },
              status: { type: 'integer', example: 404 },
              detail: { type: 'string', example: 'Event not found' },
              instance: { type: 'string', example: '/events/42' },
              correlationId: { type: 'string', format: 'uuid' },
            },
          },
        },
      },
    })
    .build();

  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, config), {
    ui: false,
    raw: ['json'],
    jsonDocumentUrl: API_DOCS_JSON_PATH,
    ...options,
  });
}
