import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { setupApiDocs } from '@app/api-docs';
import { exitOnStartupError } from '@epita-adhd/nest-observability';
import { startEventConsumer } from '@epita-adhd/nest-transport';
import { PaymentsModule } from './payments.module';

async function bootstrap() {
  const app = await NestFactory.create(PaymentsModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));

  app.enableShutdownHooks();
  setupApiDocs(app, 'payments');
  await startEventConsumer(app, 'payments');

  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap().catch(exitOnStartupError);
