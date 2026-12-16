import 'reflect-metadata';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { DataSource } from 'typeorm';
import { migrations } from '../../migrations';
import { UserEntity } from './user.entity';

describe('UserEntity', () => {
  let postgres: StartedPostgreSqlContainer;
  let dataSource: DataSource;
  let counter = 0;

  beforeAll(async () => {
    // Same major version as the identity-db service in docker-compose.yml
    postgres = await new PostgreSqlContainer('postgres:17-alpine').start();
    dataSource = new DataSource({
      type: 'postgres',
      url: postgres.getConnectionUri(),
      entities: [UserEntity],
      migrations,
    });
    await dataSource.initialize();
    await dataSource.runMigrations();
  }, 120_000);

  afterAll(async () => {
    await dataSource?.destroy();
    await postgres?.stop();
  });

  it('stores an active attendee with a generated id, timestamps and no password', async () => {
    const users = dataSource.getRepository(UserEntity);

    const saved = await users.save(users.create({ email: 'ada@example.com', name: 'Ada' }));
    const found = await users.findOneByOrFail({ id: saved.id });

    expect(found.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(found).toMatchObject({
      email: 'ada@example.com',
      name: 'Ada',
      role: 'attendee',
      status: 'active',
      passwordHash: null,
    });
    expect(found.createdAt).toBeInstanceOf(Date);
    expect(found.updatedAt).toBeInstanceOf(Date);
  });

  it('refuses a second user with the same email', async () => {
    const users = dataSource.getRepository(UserEntity);
    await users.save(users.create({ email: 'taken@example.com', name: 'First' }));

    await expect(
      users.save(users.create({ email: 'taken@example.com', name: 'Second' }))
    ).rejects.toThrow(/users_email_key/);
  });

  it('refuses an email that is not lowercase, so one address cannot be taken twice', async () => {
    const users = dataSource.getRepository(UserEntity);

    await expect(
      users.save(users.create({ email: 'Mixed.Case@Example.com', name: 'Mixed' }))
    ).rejects.toThrow(/users_email_lowercase/);
  });

  it('stores an admin, and a suspended user', async () => {
    const users = dataSource.getRepository(UserEntity);

    const saved = await users.save(
      users.create({ email: 'root@example.com', name: 'Root', role: 'admin', status: 'suspended' })
    );

    expect(await users.findOneByOrFail({ id: saved.id })).toMatchObject({
      role: 'admin',
      status: 'suspended',
    });
  });

  it.each([
    // roles inside a tenant are memberships, not a user's role
    ['a tenant role as the role', { role: 'organizer' as never }, /users_role_check/],
    ['an unknown role', { role: 'root' as never }, /users_role_check/],
    ['an unknown status', { status: 'banned' as never }, /users_status_check/],
  ])('refuses %s', async (_, invalid, constraint) => {
    const users = dataSource.getRepository(UserEntity);

    await expect(
      users.save(users.create({ email: `bad-${++counter}@example.com`, name: 'Bad', ...invalid }))
    ).rejects.toThrow(constraint);
  });
});
