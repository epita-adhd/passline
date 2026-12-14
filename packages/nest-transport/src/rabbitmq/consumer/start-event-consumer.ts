import { EventProducer } from '@epita-adhd/contracts';
import { INestApplication } from '@nestjs/common';
import { AckInterceptor } from './ack-interceptor';
import { rabbitMqOptions } from './consumer.options';
import { setupDeadLetterQueue, setupUnroutableQueue } from './dead-letter-queue';

/**
 * Starts the RabbitMQ side of a service: creates its dead-letter queue and the
 * unroutable queue, connects its queue to the events exchange, and acks every
 * message once its handler has finished (`AckInterceptor`, applied to all handlers,
 * so a handler cannot forget it). Call it in `main.ts` before `app.listen`.
 *
 * @example
 * const app = await NestFactory.create(BookingModule);
 * await startEventConsumer(app, 'booking');
 * await app.listen(process.env.PORT ?? 3000);
 */
export async function startEventConsumer(
  app: INestApplication,
  queue: EventProducer
): Promise<void> {
  await setupUnroutableQueue();
  await setupDeadLetterQueue(queue);

  app.useGlobalInterceptors(new AckInterceptor());
  app.connectMicroservice(rabbitMqOptions(queue), { inheritAppConfig: true });
  await app.startAllMicroservices();
}
