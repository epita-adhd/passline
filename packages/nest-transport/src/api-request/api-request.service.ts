import {
  CORRELATION_ID_HEADER,
  CORRELATION_ID_KEY,
  CorrelationId,
  ProblemDetails,
  TENANT_ID_HEADER,
  TENANT_ID_KEY,
  TenantId,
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
 * - The correlation ID and the tenant of the current request are sent along.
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
    const tenantId = this.cls.get<TenantId | undefined>(TENANT_ID_KEY);
    const headers: Record<string, string> = {};

    if (correlationId) {
      headers[CORRELATION_ID_HEADER] = correlationId;
    }

    if (tenantId) {
      headers[TENANT_ID_HEADER] = tenantId;
    }

    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    // Not in the `try`: a body that cannot be sent is a bug here, not a service being down
    const requestBody = body === undefined ? undefined : JSON.stringify(body);
    let response: Response;
    let responseText: string;

    try {
      response = await fetch(url, {
        method,
        headers,
        body: requestBody,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      responseText = await response.text();
    } catch (error) {
      const { name, cause } = error as Error & { cause?: { code?: string } };

      // Without the query string, which may hold a secret. The message of `error` can repeat it.
      this.logger.error(`${method} ${url.split('?')[0]} got no response: ${cause?.code ?? name}`);
      throw this.toNoResponseException(name, cause);
    }

    if (!response.ok) {
      throw new HttpException(this.readErrorDetail(responseText), response.status);
    }

    // e.g. 204 No Content
    if (responseText === '') {
      return undefined as T;
    }

    return JSON.parse(responseText) as T;
  }

  /** The messages stay vague on purpose: internal URLs must not reach the client. */
  private toNoResponseException(errorName: string, cause: unknown): HttpException {
    if (errorName === 'TimeoutError') {
      return new GatewayTimeoutException('A service did not respond in time', { cause });
    }

    return new ServiceUnavailableException('A service is unavailable', { cause });
  }

  /** Reads `detail` from the Problem Details body sent by the other service. */
  private readErrorDetail(responseText: string): string {
    const fallback = 'The request to a service failed';

    try {
      const problem = JSON.parse(responseText) as Partial<ProblemDetails>;
      return problem.detail ?? fallback;
    } catch {
      // The body wasn't JSON
      return fallback;
    }
  }
}
