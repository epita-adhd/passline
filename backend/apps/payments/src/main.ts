import { NestFactory } from '@nestjs/core';
import { setupApiDocs } from '@app/api-docs';
import { startEventConsumer } from '@epita-adhd/nest-transport';
import { PaymentsModule } from './payments.module';

async function bootstrap() {
  const app = await NestFactory.create(PaymentsModule);

  app.enableShutdownHooks();
  setupApiDocs(app, 'payments');
  await startEventConsumer(app, 'payments');

  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
