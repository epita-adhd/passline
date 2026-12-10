import { RmqOptions, Transport } from '@nestjs/microservices';

/**
 * RabbitMQ settings shared by every service. `queue` is the queue the service
 * reads its messages from: use the service name, so all its replicas share it.
 *
 * Reads RABBITMQ_HOST, RABBITMQ_USER and RABBITMQ_PASSWORD from the environment.
 *
 * @example
 * app.connectMicroservice(rabbitMqOptions('booking'));
 * await app.startAllMicroservices();
 */
export function rabbitMqOptions(queue: string): RmqOptions {
  return {
    transport: Transport.RMQ,
    options: {
      urls: [
        {
          hostname: process.env.RABBITMQ_HOST,
          port: 5672,
          username: process.env.RABBITMQ_USER,
          password: process.env.RABBITMQ_PASSWORD,
        },
      ],
      queue,
      queueOptions: {
        durable: true, // the queue survives a broker restart
        arguments: { 'x-queue-type': 'quorum' },
      },
      // A message is only removed once we confirm we processed it
      noAck: false,
    },
  };
}
