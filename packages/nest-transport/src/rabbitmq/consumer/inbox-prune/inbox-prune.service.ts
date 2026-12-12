import { Injectable, Logger } from '@nestjs/common';
import { OutboxInbox } from '@nestjs/outbox';
import { Cron, CronExpression } from '@nestjs/schedule';

export const INBOX_PRUNE_JOB = 'event-inbox-prune';

const INBOX_RETENTION = '30d';

/** Deletes old `EventInbox` records every night.*/
@Injectable()
export class InboxPruneService {
  private readonly logger = new Logger(InboxPruneService.name);

  constructor(private readonly inbox: OutboxInbox) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM, { name: INBOX_PRUNE_JOB })
  async prune(): Promise<void> {
    const deleted = await this.inbox.prune(INBOX_RETENTION);
    this.logger.log(`Deleted ${deleted} inbox records older than ${INBOX_RETENTION}`);
  }
}
