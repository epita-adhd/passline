import 'reflect-metadata';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { DataSource } from 'typeorm';
import { migrations } from '../../migrations';
import { TenantEntity } from '../../tenants/entities/tenant.entity';
import { MembershipEntity } from './membership.entity';
import { UserEntity } from './user.entity';

describe('MembershipEntity', () => {
  let postgres: StartedPostgreSqlContainer;
  let dataSource: DataSource;
  let counter = 0;

  const newUser = () => {
    const users = dataSource.getRepository(UserEntity);
    return users.save(users.create({ email: `user-${++counter}@example.com`, name: 'User' }));
  };
  const newTenant = () => {
    const tenants = dataSource.getRepository(TenantEntity);
    return tenants.save(tenants.create({ name: 'Tenant', slug: `tenant-${++counter}` }));
  };

  beforeAll(async () => {
    // Same major version as the identity-db service in docker-compose.yml
    postgres = await new PostgreSqlContainer('postgres:17-alpine').start();
    dataSource = new DataSource({
      type: 'postgres',
      url: postgres.getConnectionUri(),
      entities: [UserEntity, TenantEntity, MembershipEntity],
      migrations,
    });
    await dataSource.initialize();
    await dataSource.runMigrations();
  }, 120_000);

  afterAll(async () => {
    await dataSource?.destroy();
    await postgres?.stop();
  });

  it('stores the role of a user in a tenant, with a generated id and timestamps', async () => {
    const memberships = dataSource.getRepository(MembershipEntity);
    const [user, tenant] = [await newUser(), await newTenant()];

    const saved = await memberships.save(
      memberships.create({ userId: user.id, tenantId: tenant.id, role: 'organizer' })
    );
    const found = await memberships.findOneByOrFail({ id: saved.id });

    expect(found).toMatchObject({ userId: user.id, tenantId: tenant.id, role: 'organizer' });
    expect(found.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(found.createdAt).toBeInstanceOf(Date);
    expect(found.updatedAt).toBeInstanceOf(Date);
  });

  it('refuses a second role for the same user in the same tenant', async () => {
    const memberships = dataSource.getRepository(MembershipEntity);
    const [user, tenant] = [await newUser(), await newTenant()];
    await memberships.save(
      memberships.create({ userId: user.id, tenantId: tenant.id, role: 'organizer' })
    );

    await expect(
      memberships.save(
        memberships.create({ userId: user.id, tenantId: tenant.id, role: 'door_staff' })
      )
    ).rejects.toThrow(/memberships_tenant_user_key/);
  });

  it('lets one user have a different role in each tenant, and a tenant have several users', async () => {
    const memberships = dataSource.getRepository(MembershipEntity);
    const [ada, grace] = [await newUser(), await newUser()];
    const [liveNation, festival] = [await newTenant(), await newTenant()];

    await memberships.save([
      memberships.create({ userId: ada.id, tenantId: liveNation.id, role: 'organizer' }),
      memberships.create({ userId: ada.id, tenantId: festival.id, role: 'door_staff' }),
      memberships.create({ userId: grace.id, tenantId: liveNation.id, role: 'door_staff' }),
    ]);

    const adasRoles = await memberships.findBy({ userId: ada.id });
    expect(adasRoles).toHaveLength(2);
    expect(adasRoles).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ tenantId: liveNation.id, role: 'organizer' }),
        expect.objectContaining({ tenantId: festival.id, role: 'door_staff' }),
      ])
    );
    expect(await memberships.countBy({ tenantId: liveNation.id })).toBe(2);
  });

  it.each(['attendee', 'admin', 'owner'])('refuses %s as a role in a tenant', async (role) => {
    const memberships = dataSource.getRepository(MembershipEntity);
    const [user, tenant] = [await newUser(), await newTenant()];

    await expect(
      memberships.save(
        memberships.create({ userId: user.id, tenantId: tenant.id, role: role as never })
      )
    ).rejects.toThrow(/memberships_role_check/);
  });

  describe('links to users and tenants', () => {
    const unknownId = '5b0f5f0e-7c1d-4a6e-9a3e-0d3b1c2f4a99';

    it('refuses a user that does not exist', async () => {
      const memberships = dataSource.getRepository(MembershipEntity);
      const tenant = await newTenant();

      await expect(
        memberships.save(
          memberships.create({ userId: unknownId, tenantId: tenant.id, role: 'organizer' })
        )
      ).rejects.toThrow(/memberships_user_id_fkey/);
    });

    it('refuses a tenant that does not exist', async () => {
      const memberships = dataSource.getRepository(MembershipEntity);
      const user = await newUser();

      await expect(
        memberships.save(
          memberships.create({ userId: user.id, tenantId: unknownId, role: 'organizer' })
        )
      ).rejects.toThrow(/memberships_tenant_id_fkey/);
    });

    it('is removed with its user', async () => {
      const memberships = dataSource.getRepository(MembershipEntity);
      const [user, tenant] = [await newUser(), await newTenant()];
      await memberships.save(
        memberships.create({ userId: user.id, tenantId: tenant.id, role: 'organizer' })
      );

      await dataSource.getRepository(UserEntity).delete({ id: user.id });

      expect(await memberships.countBy({ userId: user.id })).toBe(0);
    });

    it('is removed with its tenant', async () => {
      const memberships = dataSource.getRepository(MembershipEntity);
      const [user, tenant] = [await newUser(), await newTenant()];
      await memberships.save(
        memberships.create({ userId: user.id, tenantId: tenant.id, role: 'door_staff' })
      );

      await dataSource.getRepository(TenantEntity).delete({ id: tenant.id });

      expect(await memberships.countBy({ tenantId: tenant.id })).toBe(0);
    });
  });
});
