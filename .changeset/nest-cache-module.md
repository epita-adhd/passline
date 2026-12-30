---
'@epita-adhd/nest-cache': minor
---

New package: the one cache of a service, for anything that caches. `RedisCacheModule.forRoot({ host, port, password })` registers `@nestjs/cache-manager` globally on a Redis store, so a module injects `CACHE_MANAGER` and is never given the address. A Redis failure is a cache miss, logged and never a crash: a read answers with a miss, a write is dropped, commands fail at once while disconnected, and a connection attempt gives up after a second. The connection is closed when the app shuts down. `createCacheStore()` makes the same store without Nest.
