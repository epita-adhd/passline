import { STATUS_CODES } from 'node:http';
import {
  CORRELATION_ID_HEADER,
  CORRELATION_ID_KEY,
  CorrelationId,
  ProblemDetails,
} from '@epita-adhd/contracts';
import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ClsService } from 'nestjs-cls';
import { resolveCorrelationId } from '../correlation/correlation-id';

/**
 * Turns every error thrown while handling a request into a Problem Details
 * response that includes the correlation ID.
 */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  constructor(private readonly cls: ClsService) {}

  catch(exception: unknown, host: ArgumentsHost) {
    // A failed event has no response to write. Nest then handles the error itself.
    if (host.getType() !== 'http') return;

    const request = host.switchToHttp().getRequest<Request>();
    const response = host.switchToHttp().getResponse<Response>();

    const correlationId = this.getCorrelationId(request);
    const status = exception instanceof HttpException ? exception.getStatus() : 500;
    const path = request.originalUrl.split('?')[0];

    // 4xx are the caller's mistakes. 5xx are ours, so they are logged.
    if (status >= 500) {
      this.logger.error(
        `${request.method} ${path} failed with ${status}`,
        exception instanceof Error ? exception.stack : String(exception)
      );
    }

    const problem: ProblemDetails = {
      type: 'about:blank',
      title: STATUS_CODES[status] ?? 'Error',
      status,
      detail: this.getDetail(exception),
      instance: path,
      correlationId,
    };

    response
      .status(status)
      .setHeader(CORRELATION_ID_HEADER, correlationId)
      .type('application/problem+json')
      .json(problem);
  }

  private getCorrelationId(request: Request): CorrelationId {
    // Some errors happen before the middleware has run (e.g. a body that isn't
    // valid JSON), so there is nothing stored yet.
    return (
      this.cls.get<CorrelationId | undefined>(CORRELATION_ID_KEY) ??
      resolveCorrelationId(request.headers[CORRELATION_ID_HEADER.toLowerCase()])
    );
  }

  private getDetail(exception: unknown): string {
    // The message of an unexpected error may reveal internals, so it is never sent
    if (!(exception instanceof HttpException)) {
      return 'An unexpected error occurred';
    }

    const body = exception.getResponse();

    if (typeof body === 'string') {
      return body;
    }

    // Validation errors carry a list of messages
    const { message } = body as { message?: string | string[] };

    if (Array.isArray(message)) {
      return message.join(', ');
    }

    return message ?? exception.message;
  }
}
