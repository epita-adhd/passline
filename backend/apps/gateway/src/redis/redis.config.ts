import type { RedisCacheOptions } from '@epita-adhd/nest-cache';

type Env = Record<string, string | undefined>;

const DEFAULT_REDIS_PORT = 6379;

export function redisOptions(env: Env = process.env): RedisCacheOptions {
  if (!env.REDIS_HOST) {
    throw new Error('REDIS_HOST must name the Redis the gateway caches in');
  }

  const port = env.REDIS_PORT ? Number(env.REDIS_PORT) : DEFAULT_REDIS_PORT;

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`REDIS_PORT must be a port number, got ${env.REDIS_PORT}`);
  }

  return { host: env.REDIS_HOST, port, password: env.REDIS_PASSWORD || undefined };
}
