import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { RmqContext } from '@nestjs/microservices';
import { Observable, tap } from 'rxjs';

/**
 * Acks a RabbitMQ message once its handler has finished, and rejects it (no requeue,
 * so it goes to the dead-letter queue) if the handler throws. `rabbitMqOptions`
 * turns auto-ack off, so without this the message stays unacknowledged.
 *
 * @example
 * @UseInterceptors(AckInterceptor)
 * @EventPattern(EVENT_TYPES.ORDER_CREATED)
 * async onOrderCreated(@Payload() event: EventEnvelope) {}
 */
@Injectable()
export class AckInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    // HTTP routes and other transports have nothing to ack
    if (context.getType() !== 'rpc') return next.handle();
    const rmqContext = context.switchToRpc().getContext();
    if (!(rmqContext instanceof RmqContext)) return next.handle();

    const channel = rmqContext.getChannelRef();
    const message = rmqContext.getMessage();

    return next.handle().pipe(
      tap({
        complete: () => channel.ack(message),
        // No requeue: the message would fail the same way again
        error: () => channel.nack(message, false, false),
      })
    );
  }
}
