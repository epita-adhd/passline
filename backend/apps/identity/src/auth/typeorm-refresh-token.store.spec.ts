import 'reflect-metadata';
import type { AuthenticationStorage } from '@nestjs/authentication';
import { authenticationStoreContract } from '@nestjs/authentication/testing';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { DataSource } from 'typeorm';
import { migrations } from '../migrations';
import { TypeOrmRefreshTokenStore } from './typeorm-refresh-token.store';

describe('TypeOrmRefreshTokenStore', () => {
  let postgres: StartedPostgreSqlContainer;
  let dataSource: DataSource;

  beforeAll(async () => {
    // Same major version as the identity-db service in docker-compose.yml
    postgres = await new PostgreSqlContainer('postgres:17-alpine').start();
    dataSource = new DataSource({ type: 'postgres', url: postgres.getConnectionUri(), migrations });
    await dataSource.initialize();
    await dataSource.runMigrations();
  }, 120_000);

  afterAll(async () => {
    await dataSource?.destroy();
    await postgres?.stop();
  });

  // The cases the package says every refresh token store must pass, including the concurrent ones
  // that fail a store which reads a token and then writes it
  const cases = authenticationStoreContract(
    async () => {
      await dataSource.query('TRUNCATE refresh_tokens, revoked_refresh_families');
      const storage = { registerSource: () => undefined } as unknown as AuthenticationStorage;
      return { refreshTokens: new TypeOrmRefreshTokenStore(dataSource, storage) };
    },
    { contracts: ['refreshTokens'], concurrent: true }
  );

  it('has cases to run', () => {
    expect(cases.length).toBeGreaterThan(0);
  });

  it.each(cases.map((contractCase) => [contractCase.name, contractCase] as const))(
    '%s',
    async (_name, contractCase) => {
      await contractCase.run();
    }
  );

  it('registers itself as the source of refresh tokens', () => {
    const registerSource = jest.fn();
    const store = new TypeOrmRefreshTokenStore(dataSource, {
      registerSource,
    } as unknown as AuthenticationStorage);

    expect(registerSource).toHaveBeenCalledWith({ refreshTokens: store });
  });
});
