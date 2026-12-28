import {
  CORRELATION_ID_HEADER,
  CORRELATION_ID_KEY,
  CorrelationId,
  ERROR_CODE,
  ProblemDetails,
} from '@epita-adhd/contracts';
import {
  GatewayTimeoutException,
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ClsService } from 'nestjs-cls';

const REQUEST_TIMEOUT_MS = 3000;

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/**
 * The way for the gateway and the services to call each other over HTTP.
 *
 * - The correlation ID of the current request is sent along.
 * - A call that takes longer than 3 seconds is aborted.
 * - Failures are thrown as Nest HTTP exceptions, so if the caller doesn't catch
 *   them, they reach its own client as a Problem Details response:
 *     - error response from the other service -> same status and detail
 *     - no answer in time                     -> 504 Gateway Timeout
 *     - service unreachable                   -> 503 Service Unavailable
 *
 * @example
 * const user = await this.apiRequest.get<User>('http://identity:3000/users/42');
 */
@Injectable()
export class ApiRequestService {
  private readonly logger = new Logger(ApiRequestService.name);

  constructor(private readonly cls: ClsService) {}

  get<T>(url: string): Promise<T> {
    return this.send<T>('GET', url);
  }

  post<T>(url: string, body?: unknown): Promise<T> {
    return this.send<T>('POST', url, body);
  }

  put<T>(url: string, body?: unknown): Promise<T> {
    return this.send<T>('PUT', url, body);
  }

  patch<T>(url: string, body?: unknown): Promise<T> {
    return this.send<T>('PATCH', url, body);
  }

  delete<T>(url: string): Promise<T> {
    return this.send<T>('DELETE', url);
  }

  private async send<T>(method: HttpMethod, url: string, body?: unknown): Promise<T> {
    const correlationId = this.cls.get<CorrelationId | undefined>(CORRELATION_ID_KEY);
    const headers: Record<string, string> = {};

    if (correlationId) {
      headers[CORRELATION_ID_HEADER] = correlationId;
    }

    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    let response: Response;
    let responseText: string;

    try {
      response = await fetch(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      responseText = await response.text();
    } catch (error) {
      this.logger.error(`[${correlationId}] ${method} ${url} got no response: ${String(error)}`);
      throw this.toNoResponseException(error);
    }

    if (!response.ok) {
      const { detail, code } = this.readProblem(responseText);
      throw new HttpException({ message: detail, errorCode: code }, response.status);
    }

    // e.g. 204 No Content
    if (responseText === '') {
      return undefined as T;
    }

    return JSON.parse(responseText) as T;
  }

  /** The messages stay vague on purpose: internal URLs must not reach the client. */
  private toNoResponseException(error: unknown): HttpException {
    const timedOut = (error as Error).name === 'TimeoutError';

    if (timedOut) {
      return new GatewayTimeoutException(
        { message: 'A service did not respond in time', errorCode: ERROR_CODE.SERVICE_TIMEOUT },
        { cause: error }
      );
    }

    return new ServiceUnavailableException(
      { message: 'A service is unavailable', errorCode: ERROR_CODE.SERVICE_UNAVAILABLE },
      { cause: error }
    );
  }

  /**
   * Reads `detail` and `code` from the Problem Details body sent by the other service, so the
   * error keeps its code on the way to the caller. The filter drops a code it does not know.
   */
  private readProblem(responseText: string): { detail: string; code?: ProblemDetails['code'] } {
    const fallback = 'The request to a service failed';

    try {
      const problem = JSON.parse(responseText) as Partial<ProblemDetails>;
      return { detail: problem.detail ?? fallback, code: problem.code };
    } catch {
      // The body wasn't JSON
      return { detail: fallback };
    }
  }
}
