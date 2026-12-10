import { NestFactory } from '@nestjs/core';
import { rabbitMqOptions } from '@epita-adhd/nest-transport';
import { CatalogModule } from './catalog.module';

async function bootstrap() {
  const app = await NestFactory.create(CatalogModule);

  app.connectMicroservice(rabbitMqOptions('catalog'));
  await app.startAllMicroservices();

  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
