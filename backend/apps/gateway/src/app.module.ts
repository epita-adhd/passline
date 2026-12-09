import { Module } from '@nestjs/common';
import { HealthModule } from '@passline/nest-observability';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { StatusModule } from './status/status.module';

@Module({
  imports: [HealthModule.forRoot({ database: false }), StatusModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
