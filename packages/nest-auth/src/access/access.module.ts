import { ApiRequestModule } from '@epita-adhd/nest-transport';
import { Module, type DynamicModule } from '@nestjs/common';
import { IDENTITY_URL, StatusClient } from './status-client';

export interface AccessModuleOptions {
  identityUrl: string;
}

@Module({})
export class AccessModule {
  static forRoot({ identityUrl }: AccessModuleOptions): DynamicModule {
    return {
      module: AccessModule,
      imports: [ApiRequestModule],
      providers: [{ provide: IDENTITY_URL, useValue: identityUrl }, StatusClient],
      exports: [StatusClient],
    };
  }
}
