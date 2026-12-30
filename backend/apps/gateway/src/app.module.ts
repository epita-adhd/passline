import { AccessModule, AccessTokenAuthModule } from '@epita-adhd/nest-auth';
import { Module } from '@nestjs/common';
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
    // Every route needs the access token cookie, except the public paths of nest-auth
    AccessTokenAuthModule.forRoot(accessTokenAuthOptions()),
    AccessModule.forRoot({ identityUrl: serviceUrl('identity') }),
    AuthModule,
    StatusModule,
    DocsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
