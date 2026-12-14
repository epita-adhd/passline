/** The Postgres setting that holds the active tenant inside a transaction. */
export const TENANT_SETTING = 'app.tenant_id';

/**
 * The role every tenant transaction runs as. It has no login and can't bypass row-level
 * security. Created by docker-compose (`infra/postgres/create-tenant-role.sql`).
 */
export const TENANT_ROLE = 'passline_tenant';

/**
 * The tenant of the current transaction, as SQL. '' (a connection that served a tenant
 * before) and NULL (never did) both mean "no tenant". The migration of a tenant-scoped
 * table uses the same expression in its column default and its policy.
 */
export const CURRENT_TENANT = `NULLIF(current_setting('${TENANT_SETTING}', true), '')::uuid`;
