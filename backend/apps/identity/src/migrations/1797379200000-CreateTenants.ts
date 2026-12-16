import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTenants1797379200000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(
      `CREATE TABLE tenants (
         id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
         name text NOT NULL,
         slug text NOT NULL
           CONSTRAINT tenants_slug_key UNIQUE
           CONSTRAINT tenants_slug_format CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
         status text NOT NULL DEFAULT 'active'
           CONSTRAINT tenants_status_check CHECK (status IN ('active', 'frozen', 'disabled')),
         created_at timestamptz NOT NULL DEFAULT now(),
         updated_at timestamptz NOT NULL DEFAULT now()
       )`
    );
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query('DROP TABLE tenants');
  }
}
