import { NestFactory } from '@nestjs/core';
import { setupApiDocs } from '@app/api-docs';
import { startEventConsumer } from '@epita-adhd/nest-transport';
import { IdentityModule } from './identity.module';

async function bootstrap() {
  const app = await NestFactory.create(IdentityModule);

  app.enableShutdownHooks();
  setupApiDocs(app, 'identity');
  await startEventConsumer(app, 'identity');

  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
