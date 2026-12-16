import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateUsers1797382800000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(
      `CREATE TABLE users (
         id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
         email text NOT NULL
           CONSTRAINT users_email_key UNIQUE
           CONSTRAINT users_email_lowercase CHECK (email = lower(email)),
         password_hash text,
         name text NOT NULL,
         role text NOT NULL DEFAULT 'attendee'
           CONSTRAINT users_role_check CHECK (role IN ('attendee', 'admin')),
         status text NOT NULL DEFAULT 'active'
           CONSTRAINT users_status_check CHECK (status IN ('active', 'suspended')),
         created_at timestamptz NOT NULL DEFAULT now(),
         updated_at timestamptz NOT NULL DEFAULT now()
       )`
    );
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query('DROP TABLE users');
  }
}
