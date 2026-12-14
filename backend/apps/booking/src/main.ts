import { NestFactory } from '@nestjs/core';
import { setupApiDocs } from '@app/api-docs';
import { startEventConsumer } from '@epita-adhd/nest-transport';
import { BookingModule } from './booking.module';

async function bootstrap() {
  const app = await NestFactory.create(BookingModule);

  app.enableShutdownHooks();
  setupApiDocs(app, 'booking');
  await startEventConsumer(app, 'booking');

  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
