import { NestFactory } from '@nestjs/core';
import { setupApiDocs } from '@app/api-docs';
import { startEventConsumer } from '@epita-adhd/nest-transport';
import { TicketingModule } from './ticketing.module';

async function bootstrap() {
  const app = await NestFactory.create(TicketingModule);

  app.enableShutdownHooks();
  setupApiDocs(app, 'ticketing');
  await startEventConsumer(app, 'ticketing');

  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
