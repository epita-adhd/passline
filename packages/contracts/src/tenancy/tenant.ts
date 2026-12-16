import { z } from 'zod';

/**
 * - `active`: works normally. This is the default.
 * - `frozen`: temporarily blocked.
 * - `disabled`: switched off.
 */
export const tenantStatusSchema = z.enum(['active', 'frozen', 'disabled']);

export type TenantStatus = z.infer<typeof tenantStatusSchema>;
