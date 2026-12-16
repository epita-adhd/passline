import { TenantDatabaseModule } from '@epita-adhd/nest-tenancy';
import { Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { TypeOrmModule } from '@nestjs/typeorm';
import { migrations } from './migrations';
import {
  CorrelationModule,
  ErrorsModule,
  HealthModule,
  LoggingModule,
  TypeOrmLogger,
} from '@epita-adhd/nest-observability';
import { EventOutboxModule } from '@epita-adhd/nest-transport';

@Module({
  imports: [
    LoggingModule.forRoot({ service: 'notifications' }),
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
      logger: new TypeOrmLogger(),
    }),
    TenantDatabaseModule,
    HealthModule.forRoot(),
    EventOutboxModule.register(),
  ],
  controllers: [NotificationsController],
  providers: [NotificationsService],
})
export class NotificationsModule {}
