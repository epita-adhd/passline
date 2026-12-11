import { connect } from 'amqplib';
import { deadLetterExchangeName, rabbitMqConnection } from '../config';

/**
 * Creates the place where the rejected messages of `queue` are kept: the
 * exchange `<queue>_dlx` and, behind it, the queue `<queue>_dlq`. Without them
 * RabbitMQ has nowhere to put a rejected message. Safe to call on every start.
 *
 * @example
 * await setupDeadLetterQueue('booking');
 */
export async function setupDeadLetterQueue(queue: string): Promise<void> {
  const exchange = deadLetterExchangeName(queue);
  const deadLetterQueue = `${queue}_dlq`;

  const connection = await connect(rabbitMqConnection());
  try {
    const channel = await connection.createChannel();
    // fanout: everything sent here reaches the queue, whatever its routing key
    await channel.assertExchange(exchange, 'fanout', { durable: true });
    await channel.assertQueue(deadLetterQueue, {
      durable: true,
      arguments: { 'x-queue-type': 'quorum' },
    });
    await channel.bindQueue(deadLetterQueue, exchange, '');
  } finally {
    await connection.close();
  }
}
