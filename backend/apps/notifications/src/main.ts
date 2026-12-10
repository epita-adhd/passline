import { NestFactory } from '@nestjs/core';
import { rabbitMqOptions } from '@epita-adhd/nest-transport';
import { NotificationsModule } from './notifications.module';

async function bootstrap() {
  const app = await NestFactory.create(NotificationsModule);

  app.connectMicroservice(rabbitMqOptions('notifications'));
  await app.startAllMicroservices();

  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
