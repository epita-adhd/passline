import { NestFactory } from '@nestjs/core';
import { rabbitMqOptions, setupDeadLetterQueue } from '@epita-adhd/nest-transport';
import { CatalogModule } from './catalog.module';

async function bootstrap() {
  const app = await NestFactory.create(CatalogModule);

  await setupDeadLetterQueue('catalog');
  app.connectMicroservice(rabbitMqOptions('catalog'));
  await app.startAllMicroservices();

  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
