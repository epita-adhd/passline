import { EventProducer } from '@epita-adhd/contracts';
import { INestApplication } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { AckInterceptor } from './ack-interceptor';
import { rabbitMqOptions } from './consumer.options';
import { setupDeadLetterQueue, setupUnroutableQueue } from './dead-letter-queue';
import { eventContextHook } from './event-context';

/**
 * Starts the RabbitMQ side of a service: creates its dead-letter queue and the
 * unroutable queue, connects its queue to the events exchange, and acks every
 * message once its handler has finished (`AckInterceptor`, applied to all handlers,
 * so a handler cannot forget it). Handlers run with the correlation ID, causation ID and
 * tenant of their event (`eventContextHook`), which needs `CorrelationModule`. Call it in
 * `main.ts` before `app.listen`.
 *
 * @example
 * const app = await NestFactory.create(BookingModule, { bufferLogs: true });
 * app.useLogger(app.get(Logger)); // `Logger` from nestjs-pino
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
  app
    .connectMicroservice(rabbitMqOptions(queue), {
      inheritAppConfig: true,
      // Otherwise Nest refuses the hook, with only a warning
      deferInitialization: true,
    })
    .registerPreRequestHook(eventContextHook(app.get(ClsService)));
  await app.startAllMicroservices();
}
