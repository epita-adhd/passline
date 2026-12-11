import { NestFactory } from '@nestjs/core';
import { rabbitMqOptions, setupDeadLetterQueue } from '@epita-adhd/nest-transport';
import { BookingModule } from './booking.module';

async function bootstrap() {
  const app = await NestFactory.create(BookingModule);

  await setupDeadLetterQueue('booking');
  app.connectMicroservice(rabbitMqOptions('booking'));
  await app.startAllMicroservices();

  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
