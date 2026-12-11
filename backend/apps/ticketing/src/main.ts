import { NestFactory } from '@nestjs/core';
import { rabbitMqOptions, setupDeadLetterQueue } from '@epita-adhd/nest-transport';
import { TicketingModule } from './ticketing.module';

async function bootstrap() {
  const app = await NestFactory.create(TicketingModule);

  await setupDeadLetterQueue('ticketing');
  app.connectMicroservice(rabbitMqOptions('ticketing'));
  await app.startAllMicroservices();

  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
