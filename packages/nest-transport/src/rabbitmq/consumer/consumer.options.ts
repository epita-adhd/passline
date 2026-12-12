import { EventProducer } from '@epita-adhd/contracts';
import { RmqOptions, Transport } from '@nestjs/microservices';
import { deadLetterExchangeName, eventsExchangeOptions } from '../broker';

/**
 * RabbitMQ settings of a service that receives events. `queue` is the service
 * name, so all its replicas share one queue.
 *
 * @example
 * app.connectMicroservice(rabbitMqOptions('booking'));
 */
export function rabbitMqOptions(queue: EventProducer): RmqOptions {
  return {
    transport: Transport.RMQ,
    options: {
      ...eventsExchangeOptions(),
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
    },
  };
}
