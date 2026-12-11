import { NestFactory } from '@nestjs/core';
import { rabbitMqOptions, setupDeadLetterQueue } from '@epita-adhd/nest-transport';
import { PaymentsModule } from './payments.module';

async function bootstrap() {
  const app = await NestFactory.create(PaymentsModule);

  await setupDeadLetterQueue('payments');
  app.connectMicroservice(rabbitMqOptions('payments'));
  await app.startAllMicroservices();

  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
