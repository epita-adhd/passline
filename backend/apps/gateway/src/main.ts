import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { setupApiDocs } from '@app/api-docs';
import { exitOnStartupError } from '@epita-adhd/nest-observability';
import { AppModule } from './app.module';
import { localOnly } from './docs/local-only';
import { SERVICES } from './status/services';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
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
void bootstrap().catch(exitOnStartupError);
