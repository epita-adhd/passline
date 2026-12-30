import { z } from 'zod';

/**
 * Every error code of the API, grouped by the part of the system that raises it. A code says
 * which error it is: the status code only says what kind of failure, so the frontend (and the
 * services calling each other) switch on the code, never on the `detail` text.
 *
 * Codes are `snake_case` and never change once published. To add one, add it here, throw the
 * error with `errorCode: ERROR_CODE.<NAME>` in its body, and the `ProblemDetailsFilter` puts it
 * in the response as `code`.
 *
 * @example
 * `throw new BadRequestException({ message: 'A tenant is required', errorCode: ERROR_CODE.TENANT_REQUIRED })`
 */
export const ERROR_CODE = {
  // authentication
  MISSING_CREDENTIALS: 'missing_credentials',
  INVALID_CREDENTIALS: 'invalid_credentials',
  INVALID_TOKEN: 'invalid_token',
  MISSING_REFRESH_TOKEN: 'missing_refresh_token',

  // accounts
  EMAIL_ALREADY_REGISTERED: 'email_already_registered',
  USER_NOT_FOUND: 'user_not_found',

  // tenancy
  TENANT_REQUIRED: 'tenant_required',
  INVALID_TENANT_ID: 'invalid_tenant_id',
  TENANT_NOT_FOUND: 'tenant_not_found',

  // calls between services
  SERVICE_UNAVAILABLE: 'service_unavailable',
  SERVICE_TIMEOUT: 'service_timeout',
} as const;

export const errorCodeSchema = z.enum(ERROR_CODE);

export type ErrorCode = z.infer<typeof errorCodeSchema>;
