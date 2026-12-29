import { Module } from '@nestjs/common';
import { EventOutboxModule } from './event-outbox.module';

/**
 * Gives a module of a service `EventPublisher` and `EventInbox`. Import it in every module that
 * injects one of them, and never call `EventOutboxModule.register()` yourself.
 *
 * Nest does not merge two imports of a dynamic module like `EventOutboxModule.register()`: each
 * would set the outbox up again, with its own relay, scheduler and publisher, so every scheduled
 * job would run twice. `EventsModule` is a plain module, which Nest does create once: it calls
 * `register()` a single time and re-exports the result, so all the modules that import it share
 * one outbox. The same needs (`TypeOrmModule.forRoot(...)` and `CorrelationModule` in the service,
 * `OUTBOX_RELAY=off` to turn the relay off) apply, see `EventOutboxModule`.
 *
 * @example
 * @Module({
 *   imports: [EventsModule, TypeOrmModule.forFeature([OrderEntity])],
 *   providers: [OrdersService], // can inject EventPublisher
 * })
 * export class OrdersModule {}
 */
@Module({
  imports: [EventOutboxModule.register()],
  exports: [EventOutboxModule],
})
export class EventsModule {}
