import { redisOptions } from './redis.config';

describe('redisOptions', () => {
  it('reads where Redis is from REDIS_HOST, REDIS_PORT and REDIS_PASSWORD', () => {
    expect(
      redisOptions({ REDIS_HOST: 'redis', REDIS_PORT: '6380', REDIS_PASSWORD: 'secret' })
    ).toEqual({ host: 'redis', port: 6380, password: 'secret' });
  });

  it('uses the default port, and no password when none is set', () => {
    expect(redisOptions({ REDIS_HOST: 'redis' })).toEqual({
      host: 'redis',
      port: 6379,
      password: undefined,
    });
    expect(redisOptions({ REDIS_HOST: 'redis', REDIS_PASSWORD: '' }).password).toBeUndefined();
  });

  it('stops the gateway from starting without a host, or with a port that is not one', () => {
    expect(() => redisOptions({})).toThrow(/REDIS_HOST/);
    expect(() => redisOptions({ REDIS_HOST: 'redis', REDIS_PORT: 'abc' })).toThrow(/REDIS_PORT/);
  });
});
