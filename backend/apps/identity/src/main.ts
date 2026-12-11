import { NestFactory } from '@nestjs/core';
import { rabbitMqOptions, setupDeadLetterQueue } from '@epita-adhd/nest-transport';
import { IdentityModule } from './identity.module';

async function bootstrap() {
  const app = await NestFactory.create(IdentityModule);

  await setupDeadLetterQueue('identity');
  app.connectMicroservice(rabbitMqOptions('identity'));
  await app.startAllMicroservices();

  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
