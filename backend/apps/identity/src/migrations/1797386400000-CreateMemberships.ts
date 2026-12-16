import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Not a tenant-scoped table in the sense of ADR 0002, although it has a `tenant_id`: no
 * row-level security and no grant to `passline_tenant`, because the auth code reads the
 * memberships of a user across all tenants.
 */
export class CreateMemberships1797386400000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(
      `CREATE TABLE memberships (
         id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
         user_id uuid NOT NULL
           CONSTRAINT memberships_user_id_fkey REFERENCES users (id) ON DELETE CASCADE,
         tenant_id uuid NOT NULL
           CONSTRAINT memberships_tenant_id_fkey REFERENCES tenants (id) ON DELETE CASCADE,
         role text NOT NULL
           CONSTRAINT memberships_role_check CHECK (role IN ('organizer', 'door_staff')),
         created_at timestamptz NOT NULL DEFAULT now(),
         updated_at timestamptz NOT NULL DEFAULT now(),
         CONSTRAINT memberships_tenant_user_key UNIQUE (tenant_id, user_id)
       )`
    );
    // The unique constraint above serves lookups by tenant. This one is for the memberships of a user.
    await queryRunner.query('CREATE INDEX memberships_user_id_idx ON memberships (user_id)');
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query('DROP TABLE memberships');
  }
}
