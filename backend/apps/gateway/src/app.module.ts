import { Module } from '@nestjs/common';
import {
  CorrelationModule,
  ErrorsModule,
  HealthModule,
  LoggingModule,
} from '@epita-adhd/nest-observability';
import { TenantContextModule } from '@epita-adhd/nest-tenancy';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DocsModule } from './docs/docs.module';
import { StatusModule } from './status/status.module';

@Module({
  imports: [
    LoggingModule.forRoot({ service: 'gateway' }),
    CorrelationModule,
    TenantContextModule,
    ErrorsModule,
    HealthModule.forRoot({ database: false }),
    StatusModule,
    DocsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
