import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { TenantContextMiddleware } from './tenant-context.middleware';
import { TenantContext } from './tenant-context.service';

/**
 * Reads the tenant of every request. Import once, in the root module of a service,
 * after `CorrelationModule` (it provides the request context this one writes to).
 */
@Module({
  providers: [TenantContext],
  exports: [TenantContext],
})
export class TenantContextModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(TenantContextMiddleware).forRoutes('{*path}');
  }
}
