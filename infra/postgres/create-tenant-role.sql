-- Run by each service database when it starts with an empty data directory (docker-compose.yml
-- mounts it into /docker-entrypoint-initdb.d), against POSTGRES_DB as POSTGRES_USER. To apply it
-- to an existing database, run `docker compose down -v` once.
--
-- passline_tenant is the role every tenant transaction switches to (@epita-adhd/nest-tenancy,
-- ADR 0002). POSTGRES_USER is a superuser, and a superuser ignores row-level security, so the
-- transaction gives that power up by running as this role. It has no login, and it only gets
-- the tables a migration grants it with enableTenantRls().
CREATE ROLE passline_tenant NOLOGIN;

-- The outbox tables are created later by the service itself (@nestjs/outbox), so the schema is
-- created here, and every table and sequence the service adds to it is open to the role. That
-- lets a tenant transaction publish an event and record it in the inbox atomically.
CREATE SCHEMA IF NOT EXISTS nest_outbox;
GRANT USAGE ON SCHEMA nest_outbox TO passline_tenant;
ALTER DEFAULT PRIVILEGES IN SCHEMA nest_outbox GRANT SELECT, INSERT ON TABLES TO passline_tenant;
ALTER DEFAULT PRIVILEGES IN SCHEMA nest_outbox GRANT USAGE ON SEQUENCES TO passline_tenant;
