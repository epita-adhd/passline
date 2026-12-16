import type { TenantRole } from '@epita-adhd/contracts';
import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * The role of a user in a tenant. A user has at most one role per tenant, and can belong to
 * several tenants with a different role in each.
 *
 * It does not extend `TenantScopedEntity`, although it has a `tenant_id`: the auth code reads all
 * the memberships of a user, across tenants, before any tenant is chosen, which the row-level
 * security policy of a tenant-scoped table would hide. So there is no policy and no grant to
 * `passline_tenant`: read and write it with a plain repository, never through `TenantDatabase`.
 */
@Entity('memberships')
export class MembershipEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ type: 'text' })
  role!: TenantRole;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
