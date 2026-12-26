import { z } from 'zod';
import { tenantIdSchema } from '../../tenancy';
import { tenantRoleSchema } from './tenant-role';

/**
 * A user's role in each tenant they belong to, as a map from tenant ID to role rather than a
 * list: it takes less room in the access token (see `accessTokenClaimsSchema`).
 */
export const membershipsSchema = z.record(tenantIdSchema, tenantRoleSchema);

export type Memberships = z.infer<typeof membershipsSchema>;
