import { RedisCacheModule } from '@epita-adhd/nest-cache';
import { TenantDatabaseModule } from '@epita-adhd/nest-tenancy';
import { Module } from '@nestjs/common';
import { IdentityController } from './identity.controller';
import { IdentityService } from './identity.service';
import { TypeOrmModule } from '@nestjs/typeorm';
import { migrations } from './migrations';
import { CorrelationModule, ErrorsModule, HealthModule } from '@epita-adhd/nest-observability';
import { EventsModule } from '@epita-adhd/nest-transport';
import { AuthModule } from './auth/auth.module';
import { redisOptions } from './redis/redis.config';
import { StatusesModule } from './statuses/statuses.module';
import { TenantsModule } from './tenants/tenants.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    CorrelationModule,
    ErrorsModule,
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: process.env.POSTGRES_HOST,
      port: +process.env.POSTGRES_PORT!,
      username: process.env.POSTGRES_USER,
      password: process.env.POSTGRES_PASSWORD,
      database: process.env.POSTGRES_DB,
      autoLoadEntities: true,
      // schema changes only happen through migrations, never synchronize
      synchronize: false,
      migrations,
      migrationsRun: true,
    }),
    TenantDatabaseModule,
    HealthModule.forRoot(),
    EventsModule,
    RedisCacheModule.forRoot(redisOptions()),
    AuthModule,
    StatusesModule,
    TenantsModule,
    UsersModule,
  ],
  controllers: [IdentityController],
  providers: [IdentityService],
})
export class IdentityModule {}
