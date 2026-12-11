import { DynamicModule, Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { rabbitMqClientOptions } from './publisher.options';
import { EVENTS_CLIENT } from './tokens';

/**
 * Gives a service the client that publishes to the `passline.events` exchange.
 * Import it in any module that sends events. Reads the same RABBITMQ_* variables
 * as `rabbitMqOptions`.
 *
 * It only provides the connection (`EVENTS_CLIENT`). To publish, add
 * `EventPublisher` to the providers of the module that imports it.
 *
 * @example
 * // booking.module.ts
 * @Module({
 *   imports: [EventsClientModule.register()],
 *   providers: [EventPublisher, BookingService],
 * })
 *
 * // booking.service.ts
 * constructor(private readonly events: EventPublisher) {}
 *
 * await this.events.publish({
 *   type: EVENT_TYPES.ORDER_CREATED,
 *   producer: 'booking',
 *   payload: { orderId },
 * });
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
