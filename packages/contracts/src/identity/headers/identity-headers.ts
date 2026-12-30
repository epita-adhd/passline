import { TENANT_ID_HEADER } from '../../tenancy';

/** Who is calling, as the gateway verified it. The user's ID. */
export const USER_ID_HEADER = 'X-User-Id';

/** The caller's role on the whole platform (`attendee` or `admin`). */
export const PLATFORM_ROLE_HEADER = 'X-Platform-Role';

/** The caller's role in the tenant the request names. Only set together with `X-Tenant-Id`. */
export const TENANT_ROLE_HEADER = 'X-Tenant-Role';

export const IDENTITY_HEADERS = [
  USER_ID_HEADER,
  PLATFORM_ROLE_HEADER,
  TENANT_ID_HEADER,
  TENANT_ROLE_HEADER,
] as const;
