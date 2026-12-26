import { NestFactory } from '@nestjs/core';
import { setupApiDocs } from '@app/api-docs';
import { AppModule } from './app.module';
import { csrfTrustedOrigins } from './auth/auth.config';
import { localOnly } from './docs/local-only';
import { SERVICES } from './status/services';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  // The access token travels in a cookie, which a browser attaches to requests from any site: a
  // request that changes something is refused unless it comes from this site (or a trusted
  // origin). Services only get calls from the gateway, which carry no Origin, so only the
  // gateway needs this. Before the app.use() below: it would run before the check otherwise
  app.enableCsrfProtection({ trustedOrigins: csrfTrustedOrigins() });
  // Must come before setupApiDocs, or the docs are served without this check
  app.use('/docs', localOnly);
  // The browser loads these through nginx, which serves the gateway under /api
  setupApiDocs(app, 'gateway', {
    ui: true,
    explorer: true,
    swaggerOptions: {
      urls: [
        { name: 'gateway', url: '/api/docs/json' },
        ...SERVICES.map((name) => ({ name, url: `/api/docs/services/${name}` })),
      ],
    },
  });
  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
