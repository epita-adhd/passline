import { NestFactory } from '@nestjs/core';
import { startEventConsumer } from '@epita-adhd/nest-transport';
import { NotificationsModule } from './notifications.module';

async function bootstrap() {
  const app = await NestFactory.create(NotificationsModule);

  app.enableShutdownHooks();
  await startEventConsumer(app, 'notifications');

  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
