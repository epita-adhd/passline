# What exists and operations

What multi-tenancy puts in the database and in Docker Compose, what to check when something goes wrong, and how to test code that uses it.

## What exists

| Where                                | What                                                                             | Created by                                              |
| ------------------------------------ | -------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Each service database                | Role `passline_tenant`: no login, no superuser, no `BYPASSRLS`                   | `infra/postgres/create-tenant-role.sql`, at first start |
| Each service database                | Schema `nest_outbox`, with read and insert rights for that role                  | the same script (the outbox tables come later)          |
| Each tenant-scoped table             | `tenant_id` column, index, grants, row-level security, policy `tenant_isolation` | the service's own migration                             |
| Each transaction of `TenantDatabase` | `SET LOCAL ROLE passline_tenant` and the setting `app.tenant_id`                 | `TenantDatabase.transaction`, gone at commit            |

`docker-compose.yml` mounts the script into the six `*-db` services through the `create-tenant-role` entry under `configs:`. Postgres runs a script in `/docker-entrypoint-initdb.d/` **only when it starts with an empty data directory**. After pulling a change to the script, run `docker compose down -v` once (this drops the Postgres data).

### Why a role, and why in Compose

The Postgres image creates `POSTGRES_USER` as a superuser, and a superuser ignores row-level security, even on a table with `FORCE`. All services connect as that user. Without a switch of role, every policy would silently do nothing. So each tenant transaction first becomes `passline_tenant`, which the policies do apply to.

The role is created by Compose, not by code, so that no service needs the right to create roles, and a migration never changes who can do what.

## Look at the database

```bash
# Which policies exist, and on which tables
docker compose exec catalog-db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT tablename, policyname, qual FROM pg_policies"'

# One table: columns, default, and its policies ("forced row security enabled")
docker compose exec catalog-db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "\d+ venues"'

# The role
docker compose exec catalog-db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "\du passline_tenant"'
```

To see what a tenant sees, do what `TenantDatabase` does, by hand, in `psql` (replace the table and the id):

```sql
BEGIN;
SET LOCAL ROLE passline_tenant;
SELECT set_config('app.tenant_id', '7f0c3c1e-6c1f-4d63-9a43-0f6f3a3b1a11', true);
SELECT * FROM venues;
ROLLBACK;
```

Run as the superuser without these two lines, `SELECT * FROM venues` shows every tenant.

## When something goes wrong

| Symptom                                                                     | Likely cause and fix                                                                                                                                         |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `role "passline_tenant" does not exist`                                     | The database was created before the script was mounted. `docker compose down -v`, then `up` again. Check the service's `*-db` has the `configs` entry.       |
| `permission denied for table ...`                                           | The table's migration has no `GRANT ... TO passline_tenant`.                                                                                                 |
| `permission denied for schema nest_outbox` (or its tables)                  | Same as the first row: the database predates the script.                                                                                                     |
| `permission denied for sequence ...`                                        | The table uses a serial or identity key. Use a `uuid` primary key.                                                                                           |
| A tenant sees no rows                                                       | The header names another tenant, or the rows were saved under another. Check `tenant_id` as the superuser.                                                   |
| A request sees the rows of every tenant                                     | The code reached the table outside `TenantDatabase.transaction` (a plain repository, the `DataSource`, a query builder), or on a table with no policy.       |
| `invalid input syntax for type uuid: ""`                                    | A policy or default uses `current_setting(...)::uuid` without `NULLIF(..., '')`. Use the [template](./migrations.md#why-the-tenant-expression-has-a-nullif). |
| `new row violates row-level security policy`                                | The code wrote a `tenant_id` other than the active tenant. Leave `tenantId` unset.                                                                           |
| `400 A tenant is required`                                                  | The request has no `X-Tenant-Id`, or the code runs outside a request and did not use `TenantContext.run`.                                                    |
| `duplicate key value violates unique constraint` for another tenant's value | A unique constraint without `tenant_id`. Make it `UNIQUE (tenant_id, ...)` in a new migration.                                                               |

## Testing

The package's own tests (`packages/nest-tenancy/src/**/*.test.ts`) use these techniques. Copy them.

**Test the HTTP side** (`context/tenant-context.test.ts`) with a Nest app that imports `CorrelationModule`, `ErrorsModule` and `TenantContextModule`, and `supertest`. It needs no database.

**Test the database side** (`database/tenant-database.test.ts`) against a real Postgres, never a mock: the behavior under test is Postgres's. It starts a container with `@testcontainers/postgresql`, with the same image as Compose and the same role script:

```ts
postgres = await new PostgreSqlContainer('postgres:13.2-alpine')
  .withCopyContentToContainer([
    {
      content: CREATE_TENANT_ROLE_SQL,
      target: '/docker-entrypoint-initdb.d/create-tenant-role.sql',
    },
  ])
  .start();
```

`CREATE_TENANT_ROLE_SQL` is read from `infra/postgres/create-tenant-role.sql`, so a test and Compose can never disagree. The container's user is a superuser, as in Compose, which is the case that matters: the tests prove the policy still holds.

Then start a Nest module with `TypeOrmModule.forRoot({ url: postgres.getConnectionUri(), migrations: [...], migrationsRun: true })`, `TenantDatabaseModule` and your entities, and write a small helper to run work as a tenant:

```ts
const asTenant = (tenantId: string, work: (manager: EntityManager) => Promise<unknown>) =>
  tenantContext.run(tenantId, () => tenantDatabase.transaction(work));
```

What to assert for a new tenant-scoped table: tenant A cannot read, update or delete tenant B's rows; writing a `tenant_id` of B as A is rejected; the default fills the active tenant.

These tests need **Docker running**. Run them with `npm test -w @epita-adhd/nest-tenancy`. If the services publish events in a test, set `OUTBOX_RELAY=off`, as the package's tests do.

**End to end**: `docker compose up --build`, call a route through nginx (`localhost`) with an `X-Tenant-Id` header, and check the rows with the `psql` commands above.

## Known gaps

- **Public reads across tenants** (attendees browsing published events) are not protected by the database. They use plain repositories with explicit filters: see [Who the tenant is](./resolution.md#attendees-and-requests-with-no-tenant).
- **The gateway resolution and the tenant status module are not built yet** ([ADR 0003](../adr/0003-resolve-tenant-and-status-at-the-gateway.md)). Until they are, `X-Tenant-Id` is unchecked.
- **Backing up, restoring or deleting one tenant** needs queries that filter on `tenant_id`. See the trade-offs in the ADR.
- **`RESET ROLE`** inside a tenant transaction would return to the superuser. Normal code cannot do it; only raw SQL passed into the transaction could.

## Source map

| Concern                                     | File (under `packages/nest-tenancy/src/`)           |
| ------------------------------------------- | --------------------------------------------------- |
| Header, UUID check, request context         | `context/tenant-context.middleware.ts`              |
| `get`, `require`, `run`                     | `context/tenant-context.service.ts`                 |
| Tenant transaction (role, setting)          | `database/tenant-database.service.ts`               |
| `tenant_id` column for entities             | `database/tenant-scoped.entity.ts`                  |
| Role name, setting name, the SQL expression | `database/tenant.constants.ts`                      |
| The role and the outbox grants              | `infra/postgres/create-tenant-role.sql` (repo root) |
| Header name, tenant id schema               | `packages/contracts/src/tenancy/`                   |
| The migration template, tested              | `database/tenant-database.test.ts`                  |
