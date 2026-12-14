import type { QueryRunner } from 'typeorm';

/** The Postgres setting that holds the active tenant inside a transaction. */
export const TENANT_SETTING = 'app.tenant_id';

/** The role every tenant transaction runs as. It has no login and can't bypass row-level security. */
export const TENANT_ROLE = 'passline_tenant';

const POLICY = 'tenant_isolation';

const indexName = (table: string) => `"${table}_tenant_id_idx"`;

// '' (a connection that was used for a tenant before) and NULL (never used) both mean "no tenant"
export const CURRENT_TENANT = `NULLIF(current_setting('${TENANT_SETTING}', true), '')::uuid`;

/** Table names end up in SQL text, so only plain names are accepted. */
function quotePlainName(table: string): string {
  if (!/^[a-z_][a-z0-9_]*$/i.test(table)) {
    throw new Error(`"${table}" is not a plain table name`);
  }
  return `"${table}"`;
}

/**
 * Call in the migration that creates a table with a `tenant_id uuid NOT NULL` column.
 * Afterwards, in a tenant transaction (`TenantDatabase.transaction`), the table only
 * shows, accepts and changes the rows of the active tenant. Safe to run twice.
 *
 * Needs a migration user that may create roles (a superuser, as in docker-compose).
 * Only the table is granted to the tenant role, so use a `uuid` primary key: the
 * sequence behind a serial or identity column would not be usable.
 */
export async function enableTenantRls(queryRunner: QueryRunner, table: string): Promise<void> {
  const name = quotePlainName(table);

  await queryRunner.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${TENANT_ROLE}') THEN
        CREATE ROLE ${TENANT_ROLE} NOLOGIN;
      END IF;
    EXCEPTION
      -- roles belong to the whole server: another service's migration may have just created it
      WHEN duplicate_object THEN NULL;
    END
    $$`);
  // The connection user must be allowed to switch to the role (a superuser always is)
  await queryRunner.query(`GRANT ${TENANT_ROLE} TO CURRENT_USER`);
  await queryRunner.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ${name} TO ${TENANT_ROLE}`);

  // The tenant of a new row is the active one, whatever the code says
  await queryRunner.query(
    `ALTER TABLE ${name} ALTER COLUMN tenant_id SET DEFAULT ${CURRENT_TENANT}`
  );
  await queryRunner.query(`CREATE INDEX IF NOT EXISTS ${indexName(table)} ON ${name} (tenant_id)`);

  await queryRunner.query(`ALTER TABLE ${name} ENABLE ROW LEVEL SECURITY`);
  // Without FORCE the owner of the table would bypass the policy
  await queryRunner.query(`ALTER TABLE ${name} FORCE ROW LEVEL SECURITY`);
  await queryRunner.query(`DROP POLICY IF EXISTS ${POLICY} ON ${name}`);
  // No WITH CHECK clause: Postgres then applies USING to new and changed rows too
  await queryRunner.query(
    `CREATE POLICY ${POLICY} ON ${name} USING (tenant_id = ${CURRENT_TENANT})`
  );
}

/** Call in the `down` of the migration that called `enableTenantRls`. */
export async function disableTenantRls(queryRunner: QueryRunner, table: string): Promise<void> {
  const name = quotePlainName(table);

  await queryRunner.query(`DROP POLICY IF EXISTS ${POLICY} ON ${name}`);
  await queryRunner.query(`ALTER TABLE ${name} NO FORCE ROW LEVEL SECURITY`);
  await queryRunner.query(`ALTER TABLE ${name} DISABLE ROW LEVEL SECURITY`);
  await queryRunner.query(`ALTER TABLE ${name} ALTER COLUMN tenant_id DROP DEFAULT`);
  await queryRunner.query(`DROP INDEX IF EXISTS ${indexName(table)}`);
  await queryRunner.query(`REVOKE ALL ON ${name} FROM ${TENANT_ROLE}`);
}
