import { DynamicModule, Module } from '@nestjs/common';
import {
  ClientProxyTransport,
  OutboxModule,
  OutboxStorage,
  type OutboxMessage,
} from '@nestjs/outbox';
import { fromTypeOrm, PostgresOutboxStore } from '@nestjs/outbox/postgres';
import { ScheduleModule } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { EventInbox, InboxPruneService } from '../consumer';
import { EVENTS_CLIENT, EventPublisher, EventsClientModule } from '../publisher';

const RABBITMQ_TRANSPORT = 'rabbitmq';

function toEventPacket(message: OutboxMessage) {
  return { pattern: message.topic, data: message.payload };
}

/**
 * Publishes a service's events through a transactional outbox, and lets it process
 * the events it receives once. Sent at least once, handled once.
 *
 * - **Publishing:** `EventPublisher.publish(manager, event)` saves the event in the
 *   caller's transaction. A relay in each replica then sends committed events to
 *   RabbitMQ, retrying when the broker doesn't confirm (the package default: 20
 *   attempts over about an hour). After that the event moves to the outbox dead
 *   letters until someone requeues it with `OutboxDeadLetters`.
 * - **Receiving:** `EventInbox.process(...)` skips an event a consumer already handled.
 *
 * Services import `EventsModule` instead of calling `register()`: Nest creates a dynamic module
 * again for each import, so `register()` called from two modules would set all this up twice.
 *
 * Needs `TypeOrmModule.forRoot(...)` and `CorrelationModule` in the service. The
 * outbox tables live in the schema `nest_outbox` of the service's database, created
 * on start. `OUTBOX_RELAY=off` turns the relay off in a process that only receives.
 *
 * @example
 * @Module({
 *   imports: [TypeOrmModule.forRoot(...), EventsModule],
 * })
 * export class BookingModule {}
 */
@Module({})
export class EventOutboxModule {
  static register(): DynamicModule {
    return {
      module: EventOutboxModule,
      imports: [
        // Don't import it elsewhere: each import runs every job again.
        ScheduleModule.forRoot(),
        OutboxModule.forRootAsync({
          imports: [EventsClientModule.register()],
          transports: {
            [RABBITMQ_TRANSPORT]: ClientProxyTransport(EVENTS_CLIENT, { toPacket: toEventPacket }),
          },
          useFactory: () => ({
            route: () => RABBITMQ_TRANSPORT,
            relay: { enabled: process.env.OUTBOX_RELAY !== 'off' },
          }),
        }),
      ],
      providers: [
        {
          provide: PostgresOutboxStore,
          inject: [DataSource, OutboxStorage],
          useFactory: (dataSource: DataSource, outboxStorage: OutboxStorage) =>
            new PostgresOutboxStore(
              { executor: fromTypeOrm(dataSource), migrate: true },
              outboxStorage
            ),
        },
        EventPublisher,
        EventInbox,
        InboxPruneService,
      ],
      exports: [EventPublisher, EventInbox],
    };
  }
}
