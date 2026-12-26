import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The refresh tokens of `@nestjs/authentication`, and the families that were revoked.
 *
 * Not tenant-scoped: no row-level security and no grant to `passline_tenant`. A token belongs
 * to a user, and the sign-in code reads it before any tenant is chosen.
 *
 * `user_id` and `family_id` are plain text with no foreign key. `user_id` is not `uuid` although ours
 * are: the `RefreshTokenStore` contract of `@nestjs/authentication` treats it as an opaque string
 * (its own test suite uses ids like `user-<uuid>`). A deleted user leaves tokens that nothing can
 * use, because a refresh looks the user up again, and `retain_until` and `family_expires_at` let
 * `saveRefreshToken` clear them.
 */
export class CreateRefreshTokens1797390000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(
      `CREATE TABLE refresh_tokens (
         -- SHA-256 of the token: the token itself is never stored
         id text PRIMARY KEY,
         family_id text NOT NULL,
         user_id text NOT NULL,
         created_at timestamptz NOT NULL,
         expires_at timestamptz NOT NULL,
         family_expires_at timestamptz NOT NULL,
         used_at timestamptz,
         claims jsonb
       )`
    );
    await queryRunner.query('CREATE INDEX refresh_tokens_user_id_idx ON refresh_tokens (user_id)');
    await queryRunner.query(
      'CREATE INDEX refresh_tokens_family_id_idx ON refresh_tokens (family_id)'
    );
    await queryRunner.query(
      'CREATE INDEX refresh_tokens_family_expires_at_idx ON refresh_tokens (family_expires_at)'
    );

    await queryRunner.query(
      `CREATE TABLE revoked_refresh_families (
         family_id text PRIMARY KEY,
         revoked_at timestamptz NOT NULL DEFAULT now(),
         -- once no token of the family can still be presented, the row can go
         retain_until timestamptz NOT NULL
       )`
    );
    await queryRunner.query(
      'CREATE INDEX revoked_refresh_families_retain_until_idx ON revoked_refresh_families (retain_until)'
    );
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query('DROP TABLE revoked_refresh_families');
    await queryRunner.query('DROP TABLE refresh_tokens');
  }
}
