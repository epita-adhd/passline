import { randomUUID } from 'node:crypto';
import { CORRELATION_ID_KEY } from '@epita-adhd/contracts';
import { Injectable, Logger } from '@nestjs/common';
import { OutboxInbox } from '@nestjs/outbox';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ClsService } from 'nestjs-cls';

export const INBOX_PRUNE_JOB = 'event-inbox-prune';

const INBOX_RETENTION = '30d';

/** Deletes old `EventInbox` records every night. Each run has its own correlation ID. */
@Injectable()
export class InboxPruneService {
  private readonly logger = new Logger(InboxPruneService.name);

  constructor(
    private readonly inbox: OutboxInbox,
    private readonly cls: ClsService
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM, { name: INBOX_PRUNE_JOB })
  async prune(): Promise<void> {
    await this.cls.run(async () => {
      this.cls.set(CORRELATION_ID_KEY, randomUUID());

      const deleted = await this.inbox.prune(INBOX_RETENTION);
      this.logger.log(`Deleted ${deleted} inbox records older than ${INBOX_RETENTION}`);
    });
  }
}
