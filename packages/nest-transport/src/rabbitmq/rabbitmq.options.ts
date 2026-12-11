import { RmqOptions, Transport } from '@nestjs/microservices';
import { deadLetterExchangeName, EVENTS_EXCHANGE, rabbitMqConnection } from './config';

/**
 * RabbitMQ settings shared by every service. `queue` is the queue the service
 * reads its messages from: use the service name, so all its replicas share it.
 *
 * Reads RABBITMQ_HOST, RABBITMQ_USER and RABBITMQ_PASSWORD from the environment.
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
        durable: true, // the queue survives a broker restart
        // Rejected messages are sent here instead of being thrown away
        deadLetterExchange: deadLetterExchangeName(queue),
        arguments: {
          'x-queue-type': 'quorum',
          // Don't remove a rejected message until the dead-letter queue has it
          'x-dead-letter-strategy': 'at-least-once',
          // Required by at-least-once: a full queue refuses new messages
          'x-overflow': 'reject-publish',
        },
      },
      // A message is only removed once we confirm we processed it
      noAck: false,
      // If a handler throws, reject its message
      nackOnInternalError: true,
      // The one exchange all events go through. It is created if it's missing.
      exchange: EVENTS_EXCHANGE,
      // A topic exchange routes each message by its name, e.g. "payment.succeeded"
      exchangeType: 'topic',
      // Binds the queue to the exchange for every @EventPattern the service has
      wildcards: true,
    },
  };
}

/**
 * RabbitMQ settings for a client that publishes events. Used by
 * `EventsClientModule`; you rarely need to call it directly.
 *
 * It has no queue: a publisher only needs the exchange. The exchange is created
 * if it's missing, with the same settings as the consumers use.
 */
export function rabbitMqClientOptions(): RmqOptions {
  return {
    transport: Transport.RMQ,
    options: {
      urls: [rabbitMqConnection()],
      exchange: EVENTS_EXCHANGE,
      exchangeType: 'topic',
      // Publish to the exchange with the event name as routing key
      wildcards: true,
      // NestJS sends messages as non-persistent by default, so a broker
      // restart would lose them. Persistent messages are written to disk.
      persistent: true,
      // Don't set `noAck` here: the client needs the default for its reply queue.
    },
  };
}
