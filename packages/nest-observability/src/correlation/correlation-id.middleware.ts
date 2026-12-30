import { CORRELATION_ID_HEADER, CORRELATION_ID_KEY } from '@epita-adhd/contracts';
import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { ClsService } from 'nestjs-cls';
import { resolveCorrelationId } from './correlation-id';

/**
 * Gives every incoming request a correlation ID:
 * 1. reuses the one in the X-Correlation-Id header, or creates one,
 * 2. returns it in the response, and sets it on the request headers (replacing a missing or
 *    invalid one),
 * 3. stores it for as long as the request is being handled, so that any code
 *    can read it with `cls.get(CORRELATION_ID_KEY)`.
 */
@Injectable()
export class CorrelationIdMiddleware implements NestMiddleware {
  constructor(private readonly cls: ClsService) {}

  use(request: Request, response: Response, next: NextFunction) {
    // Node lowercases the names of incoming headers
    const received = request.headers[CORRELATION_ID_HEADER.toLowerCase()];
    const correlationId = resolveCorrelationId(received);

    response.setHeader(CORRELATION_ID_HEADER, correlationId);
    request.headers[CORRELATION_ID_HEADER.toLowerCase()] = correlationId;

    // Everything called from next() runs inside this context
    this.cls.run(() => {
      this.cls.set(CORRELATION_ID_KEY, correlationId);
      next();
    });
  }
}
