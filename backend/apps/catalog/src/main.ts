import { NestFactory } from '@nestjs/core';
import { setupApiDocs } from '@app/api-docs';
import { startEventConsumer } from '@epita-adhd/nest-transport';
import { CatalogModule } from './catalog.module';

async function bootstrap() {
  const app = await NestFactory.create(CatalogModule);

  app.enableShutdownHooks();
  setupApiDocs(app, 'catalog');
  await startEventConsumer(app, 'catalog');

  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
