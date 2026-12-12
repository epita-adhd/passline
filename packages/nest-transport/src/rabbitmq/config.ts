const DEFAULT_RABBITMQ_PORT = 5672;

export function rabbitMqConnection() {
  return {
    hostname: process.env.RABBITMQ_HOST,
    port: Number(process.env.RABBITMQ_PORT) || DEFAULT_RABBITMQ_PORT,
    username: process.env.RABBITMQ_USER,
    password: process.env.RABBITMQ_PASSWORD,
  };
}

/** The topic exchange every event goes through. Each consumer binds its queue to it. */
export const EVENTS_EXCHANGE = 'passline.events';

/** The exchange that receives the messages rejected from `queue`. */
export function deadLetterExchangeName(queue: string): string {
  return `${queue}_dlx`;
}
