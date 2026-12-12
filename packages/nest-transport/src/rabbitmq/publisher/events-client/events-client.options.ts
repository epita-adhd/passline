import { RmqOptions, Transport } from '@nestjs/microservices';
import { EVENTS_EXCHANGE, rabbitMqConnection } from '../../config';

/**
 * RabbitMQ settings of the client that publishes events, used by `EventsClientModule`.
 * It has no queue: a publisher only needs the exchange, created if missing.
 */
export function rabbitMqClientOptions(): RmqOptions {
  return {
    transport: Transport.RMQ,
    options: {
      urls: [rabbitMqConnection()],
      exchange: EVENTS_EXCHANGE,
      exchangeType: 'topic',
      // Routing key is the event type
      wildcards: true,
      // Nest sends non-persistent messages by default, which a broker restart loses
      persistent: true,
      // Leave `noAck` alone: the client's reply queue needs the default
    },
  };
}
