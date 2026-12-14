import 'reflect-metadata';
import { OutboxInbox } from '@nestjs/outbox';
import { ScheduleModule, SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { describe, expect, it, vi } from 'vitest';
import { INBOX_PRUNE_JOB, InboxPruneService } from './inbox-prune.service';

describe('InboxPruneService', () => {
  it('deletes the inbox records older than 30 days', async () => {
    const prune = vi.fn(async () => 12);
    const service = new InboxPruneService({ prune } as unknown as OutboxInbox);

    await service.prune();

    expect(prune).toHaveBeenCalledTimes(1);
    expect(prune).toHaveBeenCalledWith('30d');
  });

  it('is scheduled once the application starts', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ScheduleModule.forRoot()],
      providers: [InboxPruneService, { provide: OutboxInbox, useValue: { prune: vi.fn() } }],
    }).compile();

    try {
      await moduleRef.init();

      expect(moduleRef.get(SchedulerRegistry).doesExist('cron', INBOX_PRUNE_JOB)).toBe(true);
    } finally {
      await moduleRef.close();
    }
  });
});
