import { DynamicModule, Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { HEALTH_OPTIONS } from './health.constants';
import { HealthController } from './health.controller';
import type { HealthModuleOptions } from './health.options';

@Module({})
export class HealthModule {
  static forRoot(options: HealthModuleOptions = {}): DynamicModule {
    return {
      module: HealthModule,
      imports: [TerminusModule],
      controllers: [HealthController],
      providers: [
        {
          provide: HEALTH_OPTIONS,
          useValue: { database: true, ...options },
        },
      ],
    };
  }
}
