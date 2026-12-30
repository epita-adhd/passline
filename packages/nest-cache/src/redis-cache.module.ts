import { createKeyv } from '@keyv/redis';
import { CacheModule, type CacheOptions } from '@nestjs/cache-manager';
import {
  Inject,
  Logger,
  Module,
  type DynamicModule,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type { Keyv } from 'keyv';

export interface RedisCacheOptions {
  host: string;
  port: number;
  password?: string;
}

const CACHE_STORE = Symbol('CACHE_STORE');

/**
 * The Redis store of the cache. Redis is a cache in this platform, never the only copy of
 * anything, so the store must never get in the way of a request:
 *
 * - It does not crash the app when Redis cannot be reached: the error is logged, a read answers
 *   with a miss and a write is dropped, and the client keeps reconnecting.
 * - Commands fail at once while it is not connected (no offline queue), and a connection attempt
 *   gives up after a second. The caller then goes to the source of truth.
 *
 * A Redis that is connected but does not answer is not covered here: a node-redis command has no
 * deadline once it is written. The caller that has a time budget puts its own on the read.
 */
export function createCacheStore({ host, port, password }: RedisCacheOptions): Keyv {
  const logger = new Logger('Cache');
  const store = createKeyv(
    {
      socket: {
        host,
        port,
        connectTimeout: 1000,
        reconnectStrategy: (attempt) => Math.min(attempt * 200, 5000),
      },
      password,
      disableOfflineQueue: true,
    },
    { throwOnConnectError: false, throwOnErrors: false, connectionTimeout: 1000 }
  );

  // Without a listener, Keyv throws when the connection drops, and that crashes the app
  store.on('error', (error: Error) => logger.warn(`Redis is unavailable: ${error.message}`));

  return store;
}

/** Owns the store, so it is closed when the app shuts down and nothing else has to. */
@Module({})
class CacheStoreModule implements OnApplicationShutdown {
  constructor(@Inject(CACHE_STORE) private readonly store: Keyv) {}

  static forRoot(options: RedisCacheOptions): DynamicModule {
    return {
      module: CacheStoreModule,
      providers: [{ provide: CACHE_STORE, useFactory: () => createCacheStore(options) }],
      exports: [CACHE_STORE],
    };
  }

  async onApplicationShutdown() {
    await this.store.disconnect();
  }
}

/**
 * The one cache of a service, backed by Redis: `@nestjs/cache-manager`, registered globally. Import
 * it once, in the root module, and inject `CACHE_MANAGER` (a `Cache`) anywhere else with no
 * configuration of its own: the app says where Redis is, once.
 */
@Module({})
export class RedisCacheModule {
  static forRoot(options: RedisCacheOptions): DynamicModule {
    return {
      module: RedisCacheModule,
      imports: [
        CacheModule.registerAsync({
          isGlobal: true,
          imports: [CacheStoreModule.forRoot(options)],
          inject: [CACHE_STORE],
          // `keyv` ships its types twice (ESM and CJS), and TypeScript takes the two for different
          // classes. It is the same object at runtime
          useFactory: (store: Keyv) => ({ stores: [store] as unknown as CacheOptions['stores'] }),
        }),
      ],
    };
  }
}
