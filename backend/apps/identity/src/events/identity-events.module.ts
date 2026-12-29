import { EventOutboxModule } from '@epita-adhd/nest-transport';
import { Module } from '@nestjs/common';

/**
 * The one place identity imports `EventOutboxModule.register()`. Nest does not merge two
 * imports of a dynamic module: each one would start its own relay and run every job again.
 * A module that imports it once and re-exports it can be imported by any feature module that
 * needs `EventPublisher` or `EventInbox`, and they all share one instance.
 */
@Module({
  imports: [EventOutboxModule.register()],
  exports: [EventOutboxModule],
})
export class IdentityEventsModule {}
