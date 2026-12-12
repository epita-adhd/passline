const DEFAULT_RABBITMQ_PORT = 5672;

export function rabbitMqConnection() {
  return {
    hostname: process.env.RABBITMQ_HOST,
    port: Number(process.env.RABBITMQ_PORT) || DEFAULT_RABBITMQ_PORT,
    username: process.env.RABBITMQ_USER,
    password: process.env.RABBITMQ_PASSWORD,
  };
}

export const EVENTS_EXCHANGE = 'passline.events';

export const UNROUTABLE_EXCHANGE = 'passline.events.unroutable';
export const UNROUTABLE_QUEUE = 'passline.events.unroutable';

/** The exchange that receives the messages rejected from `queue`. */
export function deadLetterExchangeName(queue: string): string {
  return `${queue}_dlx`;
}

/**
 * The exchange settings that publishers and consumers must declare identically:
 * RabbitMQ refuses to redeclare an exchange with different arguments.
 */
export function eventsExchangeOptions() {
  return {
    urls: [rabbitMqConnection()],
    exchange: EVENTS_EXCHANGE,
    exchangeType: 'topic' as const,
    wildcards: true,
    exchangeArguments: { 'alternate-exchange': UNROUTABLE_EXCHANGE },
  };
}
