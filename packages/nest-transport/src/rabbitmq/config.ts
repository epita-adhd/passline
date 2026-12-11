/** Where RabbitMQ is and how to log in, read from the environment. */
export function rabbitMqConnection() {
  return {
    hostname: process.env.RABBITMQ_HOST,
    port: 5672,
    username: process.env.RABBITMQ_USER,
    password: process.env.RABBITMQ_PASSWORD,
  };
}

/** The one exchange every event is published to. Consumers bind their queue to it. */
export const EVENTS_EXCHANGE = 'passline.events';

/** The exchange that receives the messages a queue rejects. */
export function deadLetterExchangeName(queue: string): string {
  return `${queue}_dlx`;
}
