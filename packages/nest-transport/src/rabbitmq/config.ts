export function rabbitMqConnection() {
  return {
    hostname: process.env.RABBITMQ_HOST,
    port: 5672,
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
