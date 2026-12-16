import 'reflect-metadata';
import { CORRELATION_ID_KEY } from '@epita-adhd/contracts';
import { OutboxInbox } from '@nestjs/outbox';
import { ScheduleModule, SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { ClsModule, ClsServiceManager } from 'nestjs-cls';
import { describe, expect, it, vi } from 'vitest';
import { INBOX_PRUNE_JOB, InboxPruneService } from './inbox-prune.service';

const UUID = /^[0-9a-f-]{36}$/;
const cls = ClsServiceManager.getClsService();

describe('InboxPruneService', () => {
  it('deletes the inbox records older than 30 days', async () => {
    const prune = vi.fn(async () => 12);
    const service = new InboxPruneService({ prune } as unknown as OutboxInbox, cls);

    await service.prune();

    expect(prune).toHaveBeenCalledTimes(1);
    expect(prune).toHaveBeenCalledWith('30d');
  });

  it('gives each run its own correlation ID', async () => {
    const ids: unknown[] = [];
    const prune = vi.fn(async () => ids.push(cls.get(CORRELATION_ID_KEY)));
    const service = new InboxPruneService({ prune } as unknown as OutboxInbox, cls);

    await service.prune();
    await service.prune();

    expect(ids).toEqual([expect.stringMatching(UUID), expect.stringMatching(UUID)]);
    expect(ids[0]).not.toBe(ids[1]);
  });

  it('is scheduled once the application starts', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ScheduleModule.forRoot(), ClsModule.forRoot({ global: true })],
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
