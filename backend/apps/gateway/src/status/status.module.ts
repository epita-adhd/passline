import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { StatusController } from './status.controller';
import { StatusService } from './status.service';

@Module({
  imports: [TerminusModule],
  controllers: [StatusController],
  providers: [StatusService],
})
export class StatusModule {}
