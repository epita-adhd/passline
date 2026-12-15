import { z } from 'zod';

/** Header the client sends to say which tenant (organization) a request acts in. */
export const TENANT_ID_HEADER = 'X-Tenant-Id';

/** Name of the tenant ID field wherever it is stored, e.g. in the request context. */
export const TENANT_ID_KEY = 'tenantId';

/** A tenant ID is a UUID. It is the `tenant_id` column of every tenant-scoped table. */
export const tenantIdSchema = z.uuid();

export type TenantId = z.infer<typeof tenantIdSchema>;
