import { RmqOptions, Transport } from '@nestjs/microservices';
import { EVENTS_EXCHANGE, rabbitMqConnection } from '../config';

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
