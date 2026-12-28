import type { CorrelationId } from '../correlation';
import type { ErrorCode } from './error-codes';

/**
 * Body of every error response, following RFC 9457 (Problem Details for HTTP APIs).
 * Sent with the content type `application/problem+json`.
 */
export interface ProblemDetails {
  /** URI identifying the kind of problem. `about:blank` means the status code says it all. */
  type: string;
  /** Short name of the status code, e.g. "Not Found". */
  title: string;
  /** HTTP status code. */
  status: number;
  /** What went wrong in this particular case. */
  detail: string;
  /** Which error this is, when it has a code (see `ERROR_CODE`). Switch on this, not on `detail`. */
  code?: ErrorCode;
  /** Path of the request that failed. */
  instance: string;
  /** ID to search for in the logs to see what happened. */
  correlationId: CorrelationId;
}
