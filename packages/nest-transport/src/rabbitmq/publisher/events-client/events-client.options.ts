import { RmqOptions, Transport } from '@nestjs/microservices';
import { eventsExchangeOptions } from '../../broker';

/**
 * RabbitMQ settings of the client that publishes events, used by `EventsClientModule`.
 * It has no queue: a publisher only needs the exchange, created if missing.
 */
export function rabbitMqClientOptions(): RmqOptions {
  return {
    transport: Transport.RMQ,
    options: {
      ...eventsExchangeOptions(),
      persistent: true,
    },
  };
}
