import {
  AccessGuard,
  AccessModule,
  AccessTokenAuthModule,
  IdentityHeadersInterceptor,
} from '@epita-adhd/nest-auth';
import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { CorrelationModule, ErrorsModule, HealthModule } from '@epita-adhd/nest-observability';
import { AppController } from './app.controller';
import { accessTokenAuthOptions } from './auth/auth.config';
import { AuthModule } from './auth/auth.module';
import { AppService } from './app.service';
import { DocsModule } from './docs/docs.module';
import { serviceUrl } from './status/services';
import { StatusModule } from './status/status.module';

@Module({
  imports: [
    CorrelationModule,
    ErrorsModule,
    HealthModule.forRoot({ database: false }),
    AccessTokenAuthModule.forRoot({ ...accessTokenAuthOptions(), globalGuard: false }),
    AccessModule.forRoot({ identityUrl: serviceUrl('identity') }),
    AuthModule,
    StatusModule,
    DocsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: AccessGuard },
    { provide: APP_INTERCEPTOR, useClass: IdentityHeadersInterceptor },
  ],
})
export class AppModule {}
