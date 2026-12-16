import 'reflect-metadata';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { DataSource } from 'typeorm';
import { CreateTenants1797379200000 } from '../../migrations/1797379200000-CreateTenants';
import { TenantEntity } from './tenant.entity';

describe('TenantEntity', () => {
  let postgres: StartedPostgreSqlContainer;
  let dataSource: DataSource;

  beforeAll(async () => {
    // Same major version as the identity-db service in docker-compose.yml
    postgres = await new PostgreSqlContainer('postgres:17-alpine').start();
    dataSource = new DataSource({
      type: 'postgres',
      url: postgres.getConnectionUri(),
      entities: [TenantEntity],
      migrations: [CreateTenants1797379200000],
    });
    await dataSource.initialize();
    await dataSource.runMigrations();
  }, 120_000);

  afterAll(async () => {
    await dataSource?.destroy();
    await postgres?.stop();
  });

  it('stores an active tenant with a generated id and timestamps', async () => {
    const tenants = dataSource.getRepository(TenantEntity);

    const saved = await tenants.save(
      tenants.create({ name: 'Live Nation France', slug: 'live-nation-france' })
    );
    const found = await tenants.findOneByOrFail({ id: saved.id });

    expect(found.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(found.name).toBe('Live Nation France');
    expect(found.slug).toBe('live-nation-france');
    expect(found.status).toBe('active');
    expect(found.createdAt).toBeInstanceOf(Date);
    expect(found.updatedAt).toBeInstanceOf(Date);
  });

  it.each(['frozen', 'disabled'] as const)('stores a %s tenant', async (status) => {
    const tenants = dataSource.getRepository(TenantEntity);

    const saved = await tenants.save(
      tenants.create({ name: 'Any', slug: `stored-${status}`, status })
    );

    expect((await tenants.findOneByOrFail({ id: saved.id })).status).toBe(status);
  });

  it('refuses a status that does not exist', async () => {
    const tenants = dataSource.getRepository(TenantEntity);

    await expect(
      tenants.save(tenants.create({ name: 'Any', slug: 'bad-status', status: 'archived' as never }))
    ).rejects.toThrow(/tenants_status_check/);
  });

  it('refuses a second tenant with the same slug', async () => {
    const tenants = dataSource.getRepository(TenantEntity);
    await tenants.save(tenants.create({ name: 'First', slug: 'taken' }));

    await expect(tenants.save(tenants.create({ name: 'Second', slug: 'taken' }))).rejects.toThrow(
      /tenants_slug_key/
    );
  });

  it.each(['Live Nation', 'live nation', 'live_nation', '-live', 'live-', 'live--nation', ''])(
    'refuses the slug %j, which is not lowercase words joined by hyphens',
    async (slug) => {
      const tenants = dataSource.getRepository(TenantEntity);

      await expect(tenants.save(tenants.create({ name: 'Any', slug }))).rejects.toThrow(
        /tenants_slug_format/
      );
    }
  );
});
