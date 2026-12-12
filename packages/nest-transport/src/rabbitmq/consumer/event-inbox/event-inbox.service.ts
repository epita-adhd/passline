import type { EventEnvelope } from '@epita-adhd/contracts';
import { Injectable } from '@nestjs/common';
import { OutboxInbox, type OutboxInboxResult } from '@nestjs/outbox';
import type { EntityManager } from 'typeorm';

/**
 * Makes a handler process each event once, although delivery is at least once. It
 * remembers the `eventId`s each consumer has processed, in the service's own database.
 *
 * Call it inside a transaction and write through that transaction's `manager`: the
 * record commits or rolls back with your writes, so a crash halfway leaves nothing
 * behind and the redelivery starts again.
 *
 * `consumer` names the handler, e.g. `'ticketing.order-confirmed'`. Use one name per
 * handler and keep it stable: handlers sharing a name skip each other's events, and
 * renaming one makes every past event look new.
 *
 * @example
 * @EventPattern(EVENT_TYPES.ORDER_CONFIRMED)
 * async onOrderConfirmed(@Payload() event: EventEnvelope<OrderConfirmed>) {
 *   await this.dataSource.transaction((manager) =>
 *     this.inbox.process(manager, 'ticketing.order-confirmed', event, () =>
 *       this.tickets.issue(manager, event.payload),
 *     ),
 *   );
 * }
 */
@Injectable()
export class EventInbox {
  constructor(private readonly inbox: OutboxInbox) {}

  /** Runs `work` unless `consumer` already processed this event. Resolves `{ duplicate: true }` or `{ duplicate: false, result }`. */
  process<Result>(
    manager: EntityManager,
    consumer: string,
    event: Pick<EventEnvelope, 'eventId'>,
    work: () => Result
  ): Promise<OutboxInboxResult<Awaited<Result>>> {
    return Promise.resolve(this.inbox.processInTransaction(manager, consumer, event.eventId, work));
  }
}
