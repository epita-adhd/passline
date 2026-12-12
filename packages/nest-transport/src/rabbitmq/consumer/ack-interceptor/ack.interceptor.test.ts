import 'reflect-metadata';
import { CallHandler, ExecutionContext } from '@nestjs/common';
import { RmqContext } from '@nestjs/microservices';
import { Observable, defer, lastValueFrom, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AckInterceptor } from './ack.interceptor';

let message: { content: Buffer };
let channel: { ack: ReturnType<typeof vi.fn>; nack: ReturnType<typeof vi.fn> };
let interceptor: AckInterceptor;

/** An execution context like the one Nest builds for a RabbitMQ handler. */
function rmqExecutionContext(): ExecutionContext {
  const rmqContext = new RmqContext([message, channel, 'order.created']);
  return {
    getType: () => 'rpc',
    switchToRpc: () => ({ getContext: () => rmqContext }),
  } as unknown as ExecutionContext;
}

/** A handler whose result is the given observable. */
function handlerReturning(result: Observable<unknown>): CallHandler {
  return { handle: () => result };
}

beforeEach(() => {
  // A new object per test: each delivery from RabbitMQ is its own message
  message = { content: Buffer.from('{}') };
  channel = { ack: vi.fn(), nack: vi.fn() };
  interceptor = new AckInterceptor();
});

describe('AckInterceptor', () => {
  it('acks the message once the handler has resolved, not before', async () => {
    let ackedWhenHandlerRan: boolean | undefined;
    const handler = handlerReturning(
      defer(() => {
        ackedWhenHandlerRan = channel.ack.mock.calls.length > 0;
        return of('done');
      })
    );

    const result = await lastValueFrom(interceptor.intercept(rmqExecutionContext(), handler));

    expect(result).toBe('done');
    expect(ackedWhenHandlerRan).toBe(false);
    expect(channel.ack).toHaveBeenCalledTimes(1);
    expect(channel.ack).toHaveBeenCalledWith(message);
  });

  it('does not ack when the handler fails, and rethrows the original error', async () => {
    const failure = new Error('payment gateway down');
    const handler = handlerReturning(throwError(() => failure));

    await expect(lastValueFrom(interceptor.intercept(rmqExecutionContext(), handler))).rejects.toBe(
      failure
    );

    expect(channel.ack).not.toHaveBeenCalled();
  });

  it('rejects the message without requeue when the handler fails, so it goes to the dead-letter queue', async () => {
    const handler = handlerReturning(throwError(() => new Error('boom')));

    await expect(
      lastValueFrom(interceptor.intercept(rmqExecutionContext(), handler))
    ).rejects.toThrow('boom');

    // nack(message, allUpTo = false, requeue = false)
    expect(channel.nack).toHaveBeenCalledTimes(1);
    expect(channel.nack).toHaveBeenCalledWith(message, false, false);
  });

  it('leaves HTTP requests alone, so it is safe as a global interceptor', async () => {
    const httpContext = {
      getType: () => 'http',
      switchToRpc: () => {
        throw new Error('not an RPC context');
      },
    } as unknown as ExecutionContext;

    const result = await lastValueFrom(
      interceptor.intercept(httpContext, handlerReturning(of('response')))
    );

    expect(result).toBe('response');
    expect(channel.ack).not.toHaveBeenCalled();
    expect(channel.nack).not.toHaveBeenCalled();
  });

  it('leaves non-RabbitMQ RPC calls alone (e.g. a TCP microservice handler)', async () => {
    const tcpContext = {
      getType: () => 'rpc',
      switchToRpc: () => ({ getContext: () => ({ getArgs: () => [] }) }),
    } as unknown as ExecutionContext;

    const result = await lastValueFrom(
      interceptor.intercept(tcpContext, handlerReturning(of('response')))
    );

    expect(result).toBe('response');
    expect(channel.ack).not.toHaveBeenCalled();
  });

  it('settles a message once when the interceptor is applied twice (global and on the handler)', async () => {
    const context = rmqExecutionContext();
    const handler = handlerReturning(of('done'));
    const outer = interceptor.intercept(context, {
      handle: () => interceptor.intercept(context, handler),
    });

    await lastValueFrom(outer);

    expect(channel.ack).toHaveBeenCalledTimes(1);
    expect(channel.nack).not.toHaveBeenCalled();
  });
});
