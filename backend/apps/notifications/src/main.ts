import { NestFactory } from '@nestjs/core';
import { setupApiDocs } from '@app/api-docs';
import { startEventConsumer } from '@epita-adhd/nest-transport';
import { NotificationsModule } from './notifications.module';

async function bootstrap() {
  const app = await NestFactory.create(NotificationsModule);

  app.enableShutdownHooks();
  setupApiDocs(app, 'notifications');
  await startEventConsumer(app, 'notifications');

  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
