import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ClsModule } from 'nestjs-cls';
import { CorrelationIdMiddleware } from './correlation-id.middleware';

/** Import once, in the root module of a service. Applies to all of its routes. */
@Module({
  // global: makes ClsService injectable everywhere in the service
  imports: [ClsModule.forRoot({ global: true })],
})
export class CorrelationModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(CorrelationIdMiddleware).forRoutes('{*path}');
  }
}
