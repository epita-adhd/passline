import { RmqOptions, Transport } from '@nestjs/microservices';
import { deadLetterExchangeName, EVENTS_EXCHANGE, rabbitMqConnection } from '../config';

/**
 * RabbitMQ settings of a service that receives events. `queue` is the service
 * name, so all its replicas share one queue.
 *
 * @example
 * await setupDeadLetterQueue('booking');
 * app.connectMicroservice(rabbitMqOptions('booking'));
 * await app.startAllMicroservices();
 */
export function rabbitMqOptions(queue: string): RmqOptions {
  return {
    transport: Transport.RMQ,
    options: {
      urls: [rabbitMqConnection()],
      queue,
      queueOptions: {
        durable: true,
        deadLetterExchange: deadLetterExchangeName(queue),
        arguments: {
          'x-queue-type': 'quorum',
          'x-dead-letter-strategy': 'at-least-once',
          'x-overflow': 'reject-publish',
        },
      },
      noAck: false,
      nackOnInternalError: true,
      exchange: EVENTS_EXCHANGE,
      exchangeType: 'topic',
      wildcards: true,
    },
  };
}
