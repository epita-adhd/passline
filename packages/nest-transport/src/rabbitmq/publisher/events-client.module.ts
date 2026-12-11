import { DynamicModule, Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { rabbitMqClientOptions } from './publisher.options';

/** Injection token of the client that publishes events. */
export const EVENTS_CLIENT = 'EVENTS_CLIENT';

/**
 * Gives a service a client to publish events to the `passline.events` exchange.
 * Import it in any module that sends events. Reads the same RABBITMQ_* variables
 * as `rabbitMqOptions`.
 *
 * `emit` returns an Observable that does nothing until it's subscribed to, so
 * always wait for it, otherwise nothing is sent:
 *
 * @example
 * // booking.module.ts
 * @Module({ imports: [EventsClientModule.register()] })
 *
 * // booking.service.ts
 * constructor(@Inject(EVENTS_CLIENT) private readonly events: ClientProxy) {}
 *
 * await lastValueFrom(this.events.emit(EVENT_TYPES.ORDER_CREATED, envelope));
 */
@Module({})
export class EventsClientModule {
  static register(): DynamicModule {
    return {
      module: EventsClientModule,
      imports: [ClientsModule.register([{ name: EVENTS_CLIENT, ...rabbitMqClientOptions() }])],
      // Re-export so the importing module can inject EVENTS_CLIENT
      exports: [ClientsModule],
    };
  }
}
