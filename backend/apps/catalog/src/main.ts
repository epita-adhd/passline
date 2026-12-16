import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { setupApiDocs } from '@app/api-docs';
import { exitOnStartupError } from '@epita-adhd/nest-observability';
import { startEventConsumer } from '@epita-adhd/nest-transport';
import { CatalogModule } from './catalog.module';

async function bootstrap() {
  const app = await NestFactory.create(CatalogModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));

  app.enableShutdownHooks();
  setupApiDocs(app, 'catalog');
  await startEventConsumer(app, 'catalog');

  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap().catch(exitOnStartupError);
