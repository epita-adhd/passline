export { AckInterceptor, EventInbox, rabbitMqOptions, setupDeadLetterQueue } from './consumer';
export { EventOutboxModule } from './outbox';
export {
  EVENTS_CLIENT,
  EventPublisher,
  EventsClientModule,
  rabbitMqClientOptions,
} from './publisher';
export type { PublishEventInput } from './publisher';
