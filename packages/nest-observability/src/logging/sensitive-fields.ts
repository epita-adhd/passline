/** Add a name here when the project gets a new kind of secret. */
const SENSITIVE_FIELDS = [
  'password',
  'passwordHash',
  'currentPassword',
  'newPassword',
  'token',
  'accessToken',
  'refreshToken',
  'authorization',
  'cookie',
  'secret',
  'totpSecret',
  'recoveryCodes',
  'apiKey',
  'cardNumber',
  'cardExpiry',
  'cvc',
  'cvv',
  'iban',
];

/**
 * Paths for pino's `redact`, which matches exact names at exact depths: on the line
 * itself, and up to three levels down (e.g. `dto.users[0].password`).
 *
 * This is a safety net. The real protection is to log chosen fields, never whole objects.
 */
export const REDACT_PATHS = SENSITIVE_FIELDS.flatMap((field) => [
  field,
  `*.${field}`,
  `*.*.${field}`,
  `*.*.*.${field}`,
]);
