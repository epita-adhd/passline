export const SERVICES = [
  'identity',
  'catalog',
  'booking',
  'payments',
  'ticketing',
  'notifications',
] as const;

export type ServiceName = (typeof SERVICES)[number];

/**
 * Base URL of a downstream service. Defaults to its docker compose DNS name;
 * override with e.g. IDENTITY_URL when running elsewhere.
 */
export function serviceUrl(name: ServiceName): string {
  return process.env[`${name.toUpperCase()}_URL`] ?? `http://${name}:3000`;
}
