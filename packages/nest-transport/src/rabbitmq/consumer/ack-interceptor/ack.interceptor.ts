import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { RmqContext } from '@nestjs/microservices';
import { Observable, tap } from 'rxjs';

// A message acked or nacked twice makes RabbitMQ close the channel, so each is settled once
const settledMessages = new WeakSet<object>();

/**
 * Acks a RabbitMQ message once its handler has finished, and rejects it (no requeue,
 * so it goes to the dead-letter queue) if the handler throws. `rabbitMqOptions`
 * turns auto-ack off, so without this the message stays unacknowledged.
 *
 * `startEventConsumer` applies it to every handler, so a service rarely needs to.
 * Using it on a handler as well is harmless: a message is settled only once.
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
        complete: () => {
          if (settle(message)) channel.ack(message);
        },
        // No requeue: the message would fail the same way again
        error: () => {
          if (settle(message)) channel.nack(message, false, false);
        },
      })
    );
  }
}

/** True the first time it is called for a message. */
function settle(message: object): boolean {
  if (settledMessages.has(message)) return false;
  settledMessages.add(message);
  return true;
}
