import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EVENT_TYPES } from '@epita-adhd/contracts';
import { CorrelationModule } from '@epita-adhd/nest-observability';
import { EventInbox, EventOutboxModule, EventPublisher } from '@epita-adhd/nest-transport';
import { Module } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import {
  Column,
  DataSource,
  Entity,
  type MigrationInterface,
  PrimaryGeneratedColumn,
  type QueryRunner,
  type EntityManager,
} from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TenantContext, TenantContextModule } from '../context';
import { TenantDatabase } from './tenant-database.service';
import { TenantDatabaseModule } from './tenant-database.module';
import { TenantScopedEntity } from './tenant-scoped.entity';

const CREATE_TENANT_ROLE_SQL = readFileSync(
  resolve(__dirname, '../../../../infra/postgres/create-tenant-role.sql'),
  'utf8'
);
const TENANT_A = '7f0c3c1e-6c1f-4d63-9a43-0f6f3a3b1a11';
const TENANT_B = '2b6f0d1a-3f55-4a56-8f0e-5d9d0b0e7c22';

@Entity('notes')
class Note extends TenantScopedEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  title!: string;
}

/**
 * What a service's own migration looks like. It is plain SQL on purpose: a migration is a
 * record of what the schema was, so it must not call code that can change later. This is
 * the template of docs/multi-tenancy/migrations.md.
 */
class CreateNotes1700000000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(
      `CREATE TABLE notes (
         id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
         -- filled in from the active tenant when the code leaves it out
         tenant_id uuid NOT NULL DEFAULT NULLIF(current_setting('app.tenant_id', true), '')::uuid,
         title text NOT NULL
       )`
    );
    await queryRunner.query(`CREATE INDEX notes_tenant_id_idx ON notes (tenant_id)`);
    await queryRunner.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON notes TO passline_tenant`);
    await queryRunner.query(`ALTER TABLE notes ENABLE ROW LEVEL SECURITY`);
    // Without FORCE, the owner of the table would bypass the policy
    await queryRunner.query(`ALTER TABLE notes FORCE ROW LEVEL SECURITY`);
    // No WITH CHECK clause: Postgres then applies USING to new and changed rows too
    await queryRunner.query(
      `CREATE POLICY tenant_isolation ON notes
         USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)`
    );
  }

  async down(queryRunner: QueryRunner) {
    // Dropping the table drops its policy, index and grants with it
    await queryRunner.query('DROP TABLE notes');
  }
}

let postgres: StartedPostgreSqlContainer;
let moduleRef: TestingModule;
let tenantDatabase: TenantDatabase;
let tenantContext: TenantContext;
let eventPublisher: EventPublisher;
let eventInbox: EventInbox;
let dataSource: DataSource;

/** Runs `work` the way a request of this tenant would. */
const asTenant = <T>(tenantId: string, work: Parameters<TenantDatabase['transaction']>[0]) =>
  tenantContext.run(tenantId, () => tenantDatabase.transaction(work) as Promise<T>);

beforeAll(async () => {
  // Same version as docker-compose.yml. The container's user is a superuser, like the one compose creates.
  process.env.OUTBOX_RELAY = 'off'; // nothing here listens to the broker
  postgres = await new PostgreSqlContainer('postgres:13.2-alpine')
    // The script docker-compose runs when each service database starts
    .withCopyContentToContainer([
      {
        content: CREATE_TENANT_ROLE_SQL,
        target: '/docker-entrypoint-initdb.d/create-tenant-role.sql',
      },
    ])
    .start();

  @Module({
    imports: [
      CorrelationModule,
      TypeOrmModule.forRoot({
        type: 'postgres',
        url: postgres.getConnectionUri(),
        entities: [Note],
        migrations: [CreateNotes1700000000000],
        migrationsRun: true,
        synchronize: false,
      }),
      TenantContextModule,
      TenantDatabaseModule,
      EventOutboxModule.register(),
    ],
  })
  class TestAppModule {}

  moduleRef = await Test.createTestingModule({ imports: [TestAppModule] }).compile();
  await moduleRef.init();
  tenantDatabase = moduleRef.get(TenantDatabase);
  tenantContext = moduleRef.get(TenantContext);
  eventPublisher = moduleRef.get(EventPublisher);
  eventInbox = moduleRef.get(EventInbox);
  dataSource = moduleRef.get(DataSource);
}, 120_000);

afterAll(async () => {
  delete process.env.OUTBOX_RELAY;
  await moduleRef?.close();
  await postgres?.stop();
});

describe('reading in a tenant transaction', () => {
  it('only returns the rows of that tenant', async () => {
    await asTenant(TENANT_A, (manager) => manager.save(Note, { title: 'a1' }));
    await asTenant(TENANT_B, (manager) => manager.save(Note, { title: 'b1' }));

    const seenByA = await asTenant<Note[]>(TENANT_A, (manager) => manager.find(Note));
    const seenByB = await asTenant<Note[]>(TENANT_B, (manager) => manager.find(Note));

    expect(seenByA.map((note) => note.title)).toEqual(['a1']);
    expect(seenByB.map((note) => note.title)).toEqual(['b1']);
  });
});

describe('the setup of these tests', () => {
  it('connects as a superuser, which would see every row if the transaction did not give that power up', async () => {
    const [{ rolsuper }] = await dataSource.query(
      'SELECT rolsuper FROM pg_roles WHERE rolname = current_user'
    );
    const all = await dataSource.query('SELECT title FROM notes');

    expect(rolsuper).toBe(true);
    expect(all.length).toBeGreaterThanOrEqual(2);
  });
});

describe('writing in a tenant transaction', () => {
  it('saves new rows under the active tenant', async () => {
    const saved = await asTenant<Note>(TENANT_A, (manager) =>
      manager.save(Note, { title: 'owned by a' })
    );

    expect(saved.tenantId).toBe(TENANT_A);
  });

  it('rejects a row that names another tenant', async () => {
    const insertForB = asTenant(TENANT_A, (manager) =>
      manager.query('INSERT INTO notes (tenant_id, title) VALUES ($1, $2)', [TENANT_B, 'planted'])
    );

    await expect(insertForB).rejects.toThrow(/row-level security/);
  });

  it('cannot move a row to another tenant', async () => {
    const note = await asTenant<Note>(TENANT_A, (manager) => manager.save(Note, { title: 'mine' }));

    const move = asTenant(TENANT_A, (manager) =>
      manager.query('UPDATE notes SET tenant_id = $1 WHERE id = $2', [TENANT_B, note.id])
    );

    await expect(move).rejects.toThrow(/row-level security/);
  });

  it('cannot update or delete the rows of another tenant', async () => {
    const note = await asTenant<Note>(TENANT_B, (manager) =>
      manager.save(Note, { title: 'b keeps this' })
    );

    await asTenant(TENANT_A, async (manager) => {
      await manager.update(Note, { id: note.id }, { title: 'hacked' });
      await manager.delete(Note, { id: note.id });
    });

    const [afterwards] = await dataSource.query('SELECT title FROM notes WHERE id = $1', [note.id]);
    expect(afterwards.title).toBe('b keeps this');
  });

  it('rolls everything back when the work fails', async () => {
    const failing = asTenant(TENANT_A, async (manager) => {
      await manager.save(Note, { title: 'never committed' });
      throw new Error('boom');
    });

    await expect(failing).rejects.toThrow('boom');
    const rows = await dataSource.query(`SELECT id FROM notes WHERE title = 'never committed'`);
    expect(rows).toHaveLength(0);
  });
});

describe('a tenant transaction', () => {
  it('fails when there is no active tenant', async () => {
    await expect(tenantDatabase.transaction((manager) => manager.find(Note))).rejects.toThrow(
      /tenant is required/
    );
  });

  it('leaves nothing behind on the pooled connection', async () => {
    await asTenant(TENANT_A, (manager) => manager.find(Note));

    // Whatever connection the pool hands out next: no role switch, no tenant
    const [{ current_user: user, tenant }] = await dataSource.query(
      `SELECT current_user, NULLIF(current_setting('app.tenant_id', true), '') AS tenant`
    );
    expect(user).not.toBe('passline_tenant');
    expect(tenant).toBeNull();
  });

  it('shows no rows to the tenant role when no tenant is set', async () => {
    const visible = await dataSource.transaction(async (manager) => {
      await manager.query('SET LOCAL ROLE passline_tenant');
      return manager.query('SELECT id FROM notes');
    });

    expect(visible).toHaveLength(0);
  });

  it('can also be started outside a request, with TenantContext.run', async () => {
    const seen = await tenantContext.run(TENANT_B, () =>
      tenantDatabase.transaction((manager) => manager.find(Note))
    );

    expect(seen.every((note) => note.tenantId === TENANT_B)).toBe(true);
    expect(seen.length).toBeGreaterThan(0);
  });
});

describe('events in a tenant transaction', () => {
  const publishOrderCreated = (manager: EntityManager) =>
    eventPublisher.publish(manager, {
      type: EVENT_TYPES.ORDER_CREATED,
      producer: 'booking',
      payload: { orderId: '0f4a2a0e-6f6a-4a38-9d5e-2f3b9d1f6c11' },
    });

  const outboxIds = async () =>
    (await dataSource.query('SELECT id FROM nest_outbox.messages')).map(
      (row: { id: string }) => row.id
    );

  it('saves an event in the same transaction as the tenant rows', async () => {
    const event = await asTenant<{ eventId: string }>(TENANT_A, async (manager) => {
      await manager.save(Note, { title: 'with an event' });
      return publishOrderCreated(manager);
    });

    expect(await outboxIds()).toContain(event.eventId);
  });

  it('drops the event when the transaction rolls back', async () => {
    let eventId = '';
    const failing = asTenant(TENANT_A, async (manager) => {
      eventId = (await publishOrderCreated(manager)).eventId;
      throw new Error('boom');
    });

    await expect(failing).rejects.toThrow('boom');
    expect(await outboxIds()).not.toContain(eventId);
  });

  it('lets the inbox skip an event a consumer already handled', async () => {
    const event = { eventId: '5d0c6c2e-8b7e-4c43-8a54-2f9d1c7f0a33' };
    const handle = () =>
      asTenant(TENANT_B, (manager) =>
        eventInbox.process(manager, 'tests.handler', event, () => 'ok')
      );

    expect(await handle()).toMatchObject({ duplicate: false });
    expect(await handle()).toMatchObject({ duplicate: true });
  });
});

describe('the migration of a tenant-scoped table', () => {
  it('can be reverted and run again', async () => {
    await dataSource.undoLastMigration();
    const [{ exists }] = await dataSource.query(
      `SELECT to_regclass('public.notes') IS NOT NULL AS exists`
    );
    expect(exists).toBe(false);

    await dataSource.runMigrations();
    const seenByA = await asTenant<Note[]>(TENANT_A, (manager) => manager.find(Note));
    expect(seenByA).toEqual([]);
  });
});
