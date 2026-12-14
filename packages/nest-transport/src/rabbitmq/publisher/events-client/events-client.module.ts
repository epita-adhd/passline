import { DynamicModule, Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { rabbitMqClientOptions } from './events-client.options';
import { EVENTS_CLIENT } from './tokens';

/**
 * Provides `EVENTS_CLIENT`, the client that sends to the `passline.events` exchange.
 * Only the outbox relay in `EventOutboxModule` should use it: services publish with
 * `EventPublisher`, because sending through the client directly skips the outbox.
 */
@Module({})
export class EventsClientModule {
  static register(): DynamicModule {
    return {
      module: EventsClientModule,
      imports: [ClientsModule.register([{ name: EVENTS_CLIENT, ...rabbitMqClientOptions() }])],
      exports: [ClientsModule],
    };
  }
}
