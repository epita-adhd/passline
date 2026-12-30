import 'reflect-metadata';
import { CACHE_MANAGER, type Cache } from '@nestjs/cache-manager';
import { Inject, Injectable, Module, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { RedisContainer, type StartedRedisContainer } from '@testcontainers/redis';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { RedisCacheModule } from './redis-cache.module';

/** Something that has nothing to do with the status of tenants: any module may cache with it. */
@Injectable()
class SessionCache {
  constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  remember(key: string, value: string) {
    return this.cache.set(key, value, 30_000);
  }

  recall(key: string) {
    return this.cache.get<string>(key);
  }
}

// It does not import the cache module: it is global
@Module({ providers: [SessionCache], exports: [SessionCache] })
class FeatureModule {}

describe('the cache every module of a service can use', () => {
  let container: StartedRedisContainer;

  beforeAll(async () => {
    container = await new RedisContainer('redis:7-alpine').start();
  }, 120_000);

  afterAll(async () => {
    await container?.stop();
  });

  const start = async (options: { host: string; port: number; password?: string }) => {
    const moduleRef = await Test.createTestingModule({
      imports: [RedisCacheModule.forRoot(options), FeatureModule],
    }).compile();
    const app: INestApplication = moduleRef.createNestApplication();
    await app.init();
    return { app, cache: app.get(SessionCache) };
  };

  const reachable = () => ({ host: container.getHost(), port: container.getPort() });
  // Nothing listens on port 1
  const unreachable = () => ({ host: '127.0.0.1', port: 1 });

  /** How many clients Redis sees, this check itself included. */
  const connectedClients = async () => {
    const { output } = await container.exec(['redis-cli', 'info', 'clients']);
    return Number(/connected_clients:(\d+)/.exec(output)?.[1]);
  };

  it('is injected where it is needed, without that module importing the cache module', async () => {
    const { app, cache } = await start(reachable());

    await cache.remember('greeting', 'hello');

    expect(await cache.recall('greeting')).toBe('hello');
    await app.close();
  });

  it('is the same cache for every module: one connection per service', async () => {
    const { app } = await start(reachable());

    expect(app.select(FeatureModule).get(CACHE_MANAGER)).toBe(app.get(CACHE_MANAGER));
    await app.close();
  });

  it('is shared through Redis, as the two gateway replicas share it', async () => {
    const first = await start(reachable());
    const second = await start(reachable());

    await first.cache.remember('shared', 'yes');

    expect(await second.cache.recall('shared')).toBe('yes');
    await first.app.close();
    await second.app.close();
  });

  describe('when Redis cannot be reached', () => {
    it('does not stop the app from starting, or crash it', async () => {
      const { app } = await start(unreachable());

      await expect(app.close()).resolves.toBeUndefined();
    });

    it('answers a read with a miss at once, instead of holding the request', async () => {
      const { app, cache } = await start(unreachable());
      const started = Date.now();

      const value = await cache.recall('greeting');

      expect(value).toBeUndefined();
      expect(Date.now() - started).toBeLessThan(1500);
      await app.close();
    });

    it('lets a write go by without an error: the caller already has the value', async () => {
      const { app, cache } = await start(unreachable());

      await expect(cache.remember('greeting', 'hello')).resolves.not.toThrow();
      await app.close();
    });
  });

  it('closes its connection when the app shuts down', async () => {
    const { app, cache } = await start(reachable());
    await cache.remember('greeting', 'hello');
    const open = await connectedClients();

    await app.close();

    // The connection closes a moment after the call
    await vi.waitFor(async () => expect(await connectedClients()).toBeLessThan(open));
  });
});
