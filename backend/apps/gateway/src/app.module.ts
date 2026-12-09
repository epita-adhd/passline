import { Module } from '@nestjs/common';
import { CorrelationModule, ErrorsModule, HealthModule } from '@epita-adhd/nest-observability';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { StatusModule } from './status/status.module';

@Module({
  imports: [
    CorrelationModule,
    ErrorsModule,
    HealthModule.forRoot({ database: false }),
    StatusModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
