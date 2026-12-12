import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { RmqContext } from '@nestjs/microservices';
import { Observable, tap } from 'rxjs';

/**
 * Confirms a RabbitMQ message to the broker once its handler has finished.
 * `rabbitMqOptions` turns off auto-ack, so without this the message stays
 * unacknowledged and RabbitMQ keeps it.
 *
 * @example
 * @UseInterceptors(AckInterceptor)
 * @EventPattern(EVENT_TYPES.ORDER_CREATED)
 * async onOrderCreated(@Payload() event: EventEnvelope) {}
 */
@Injectable()
export class AckInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    // Only RabbitMQ handlers have something to ack: HTTP routes and other transports pass through
    if (context.getType() !== 'rpc') return next.handle();
    const rmqContext = context.switchToRpc().getContext();
    if (!(rmqContext instanceof RmqContext)) return next.handle();

    const channel = rmqContext.getChannelRef();
    const message = rmqContext.getMessage();

    return next.handle().pipe(
      tap({
        complete: () => channel.ack(message),
        // Not requeued: it would fail again. RabbitMQ sends it to the dead-letter queue.
        error: () => channel.nack(message, false, false),
      })
    );
  }
}
