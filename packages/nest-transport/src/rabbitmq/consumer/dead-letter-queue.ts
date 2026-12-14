import { EventProducer } from '@epita-adhd/contracts';
import { Channel, connect } from 'amqplib';
import {
  UNROUTABLE_EXCHANGE,
  UNROUTABLE_QUEUE,
  deadLetterExchangeName,
  rabbitMqConnection,
} from '../broker';

async function withChannel(work: (channel: Channel) => Promise<void>): Promise<void> {
  const connection = await connect(rabbitMqConnection());
  try {
    await work(await connection.createChannel());
  } finally {
    await connection.close();
  }
}

/**
 * Creates where the rejected messages of `queue` are kept: the exchange
 * `<queue>_dlx` and the queue `<queue>_dlq` behind it. Safe to call on every start.
 *
 * @example
 * await setupDeadLetterQueue('booking');
 */
export async function setupDeadLetterQueue(queue: EventProducer): Promise<void> {
  const exchange = deadLetterExchangeName(queue);
  const deadLetterQueue = `${queue}_dlq`;

  await withChannel(async (channel) => {
    await channel.assertExchange(exchange, 'fanout', { durable: true });
    await channel.assertQueue(deadLetterQueue, {
      durable: true,
      arguments: { 'x-queue-type': 'quorum' },
    });
    await channel.bindQueue(deadLetterQueue, exchange, '');
  });
}

/**
 * Creates where the events that no queue was bound for are kept (see
 * `UNROUTABLE_EXCHANGE`). Must exist before the events exchange is used, so every
 * service calls it on start. Safe to call on every start.
 */
export async function setupUnroutableQueue(): Promise<void> {
  await withChannel(async (channel) => {
    await channel.assertExchange(UNROUTABLE_EXCHANGE, 'fanout', { durable: true });
    await channel.assertQueue(UNROUTABLE_QUEUE, {
      durable: true,
      arguments: { 'x-queue-type': 'quorum' },
    });
    await channel.bindQueue(UNROUTABLE_QUEUE, UNROUTABLE_EXCHANGE, '');
  });
}
