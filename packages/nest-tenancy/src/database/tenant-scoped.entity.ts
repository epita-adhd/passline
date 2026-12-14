import { Column } from 'typeorm';
import { CURRENT_TENANT } from './tenant.constants';

/**
 * Base class of every entity whose table is protected by the migration template of `docs/multi-tenancy/migrations.md`.
 *
 * Leave `tenantId` unset when saving: the database fills it in from the active tenant.
 * A different one is rejected by the row-level security policy.
 */
export abstract class TenantScopedEntity {
  @Column({ name: 'tenant_id', type: 'uuid', update: false, default: () => CURRENT_TENANT })
  tenantId!: string;
}
