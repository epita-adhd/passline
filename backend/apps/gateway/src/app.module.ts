import { AccessTokenAuthModule } from '@epita-adhd/nest-auth';
import { RedisCacheModule } from '@epita-adhd/nest-cache';
import { Module } from '@nestjs/common';
import { CorrelationModule, ErrorsModule, HealthModule } from '@epita-adhd/nest-observability';
import { AppController } from './app.controller';
import { accessTokenAuthOptions } from './auth/auth.config';
import { AuthModule } from './auth/auth.module';
import { AppService } from './app.service';
import { DocsModule } from './docs/docs.module';
import { redisOptions } from './redis/redis.config';
import { StatusModule } from './status/status.module';

@Module({
  imports: [
    CorrelationModule,
    ErrorsModule,
    HealthModule.forRoot({ database: false }),
    // The one cache of the gateway (@nestjs/cache-manager, on Redis), for anything that caches:
    // global, so the modules that need it inject CACHE_MANAGER without being given the address
    RedisCacheModule.forRoot(redisOptions()),
    // Every route needs the access token cookie, except the public paths of nest-auth
    AccessTokenAuthModule.forRoot(accessTokenAuthOptions()),
    AuthModule,
    StatusModule,
    DocsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
