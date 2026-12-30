import { z } from 'zod';
import { tenantIdSchema } from '../../tenancy';
import { tenantStatusSchema } from './tenant-status';
import { userStatusSchema } from './user-status';

/**
 * Query of identity's `GET /statuses`: who is calling, and the tenant the request names in
 * `X-Tenant-Id`, if it names one. Only the named tenant is asked about: the other memberships
 * of the user do not change what this request may do.
 */
export const statusLookupQuerySchema = z.object({
  userId: z.uuid(),
  tenantId: tenantIdSchema.optional(),
});

export type StatusLookupQuery = z.infer<typeof statusLookupQuerySchema>;

/** Answer of `GET /statuses`. `tenant` is there when the query named a tenant, and only then. */
export const statusLookupResultSchema = z.object({
  user: userStatusSchema,
  tenant: tenantStatusSchema.optional(),
});

export type StatusLookupResult = z.infer<typeof statusLookupResultSchema>;
