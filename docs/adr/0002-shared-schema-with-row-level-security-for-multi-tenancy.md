# ADR-0002: Use a shared schema with row-level security for multi-tenancy

- **Status:** Accepted
- **Date:** 2026-12-14
- **Deciders:** Ali ElRogbany

## Context

Passline is used by organizations that sell tickets. Each organization is a **tenant**, and its venues, events, ticket categories and door staff must never be visible to another tenant. A person is not tied to one tenant: the same user can be an organizer in one organization and door staff in another, while an attendee acts across the whole platform and belongs to no tenant.

We cannot say how many tenants there will be. An admin creates each tenant together with its first organizer ([ADR 0003](./0003-resolve-tenant-and-status-at-the-gateway.md)), so the design must work for ten tenants and for ten thousand, without any provisioning step per new tenant beyond creating its rows.

Constraints from the rest of the architecture:

- **Each domain service owns its own Postgres database** (identity, catalog, booking, and so on). Tenancy is therefore a question for each service, not one global one, and a tenant has no database of its own across services.
- **The schema changes only through TypeORM migrations**, which run when a service starts (`migrationsRun: true`). The database setup stays as it is: one database and one connection user per service.
- **Services run as several replicas** behind a connection pool, so anything the database remembers about "the current tenant" must not outlive a transaction.

We need isolation that does not depend on every developer remembering a `WHERE tenant_id = ...` in every query.

## Decision

We use **one schema per service, shared by all tenants, with Postgres row-level security (RLS)**.

- Every tenant-scoped table has a `tenant_id uuid NOT NULL` column.
- A policy on the table only lets a row through when its `tenant_id` equals the tenant of the current transaction. The policy covers reads, inserts, updates and deletes.
- The shared package `@epita-adhd/nest-tenancy` makes this the only path: `TenantDatabase.transaction()` opens a transaction, sets the tenant with `set_config('app.tenant_id', ..., true)` (local to the transaction) and gives the code a TypeORM `EntityManager`.
- Services protect a table with plain SQL in the migration that creates it (a template is in the [multi-tenancy guide](../multi-tenancy/migrations.md)), and extend `TenantScopedEntity` in the entity. The package has no migration helper: a migration records what the schema was, so it must not call code that can change.
- A user's role in each tenant is data of the identity service (a membership: user, tenant, role). It goes in the access token, and the gateway checks it before the `X-Tenant-Id` header is trusted ([ADR 0003](./0003-resolve-tenant-and-status-at-the-gateway.md)). Users, and data only an attendee uses, have no `tenant_id`. Bookings and tickets keep the tenant of their event.

This ADR does not cover how roles and permissions are modelled or how tokens are signed. How a request names its tenant, who checks it and what a tenant's status does are in ADR 0003.

## Options considered

|                                         | Shared schema + RLS (chosen)                               | Schema per tenant                                      | Database per tenant                                  |
| --------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------ | ---------------------------------------------------- |
| Cost of adding a tenant                 | One row                                                    | `CREATE SCHEMA` and every migration                    | `CREATE DATABASE`, every migration, a new pool       |
| Applying a migration                    | Once                                                       | Once per tenant                                        | Once per tenant                                      |
| Isolation guaranteed by                 | A policy in the database                                   | Separate tables, `search_path` must be set per request | Separate databases                                   |
| What a bug in the app can leak          | Nothing, as long as the code goes through `TenantDatabase` | The wrong schema is the one in `search_path`           | The wrong connection is used                         |
| Fit with TypeORM and Nest               | One `DataSource`, as today                                 | A `DataSource` or `search_path` switch per tenant      | One `DataSource` per tenant, created at runtime      |
| Queries across tenants (admin, reports) | Plain SQL                                                  | `UNION` over every schema                              | Not possible in SQL, must be done in code            |
| Backup, restore or delete one tenant    | Needs queries that filter on `tenant_id`                   | `pg_dump --schema`                                     | Backup of one database                               |
| A heavy tenant slows the others         | Yes                                                        | Yes (same server)                                      | Only if they share a server                          |
| Fits an unknown number of tenants       | Yes                                                        | No: thousands of schemas bloat the catalog             | No: connections and migrations grow with the tenants |

### Why not a schema per tenant

Every tenant adds a full copy of every table to the catalog, and every migration has to run once per schema. A migration that fails halfway leaves the tenants in different versions, and the code has to cope with that. TypeORM binds a `DataSource` to a schema and runs migrations against one, so we would write the loop and the bookkeeping ourselves. Onboarding becomes a provisioning step that can fail. This is the right trade when there are few, large tenants who need to be exported or deleted as a unit. We expect many small ones.

### Why not a database per tenant

It gives the strongest isolation and the easiest per-tenant backup, restore and data residency. But a Postgres connection belongs to one database, so every tenant needs its own pool, and the number of connections grows with the number of tenants, not with the traffic. Nest services would have to create and cache `DataSource` objects at runtime and run migrations against each one. Nothing can join across tenants, which the admin stories (D1) and the organizer reports (O5) are likely to need. It does not fit an open number of tenants.

### Why RLS and not only `WHERE tenant_id = ?` in the code

A shared schema without RLS is the simplest, and the [Nest multi-tenant tutorial](https://docs.nestjs.com/tutorials/multi-tenant-saas) does it with a `WHERE` clause. But then isolation depends on every query in every service, written by every contributor, including the ones that will be added at the end of the project. One forgotten `WHERE`, or a query builder with a condition in the wrong place, returns another tenant's events. TypeORM has no row-level security support of its own, so we use plain Postgres: a [policy](https://www.postgresql.org/docs/current/ddl-rowsecurity.html) makes the database apply the filter, and a forgotten `WHERE` returns the tenant's own rows only.

## Consequences

### What becomes easier

- Adding a tenant costs nothing, and a migration runs once.
- Isolation does not rely on each query. Inside `TenantDatabase.transaction()`, a repository method that forgets the tenant still cannot read or write another one's rows, and an insert for another tenant is refused.
- New tenant-scoped tables in any service need one line in the migration and one base class.
- The tests can check isolation against a real Postgres (`@testcontainers/postgresql`) instead of reading the code for `WHERE` clauses.

### What becomes harder

- **A superuser ignores RLS.** The Postgres image creates its `POSTGRES_USER` as a superuser, and so does our `docker-compose.yml`. A table owner also bypasses a policy unless the table is `FORCE`d. If the policy were the only protection, it would do nothing here and we would not notice. So `docker-compose.yml` creates a role without login, `passline_tenant`, in every service database (`infra/postgres/create-tenant-role.sql`, run by the Postgres image when its data directory is empty), each table's migration grants it the table, and `TenantDatabase.transaction()` runs `SET LOCAL ROLE passline_tenant` first. Services never create roles themselves. The tests connect as a superuser on purpose.
- **Tenant-scoped data must only be reached through `TenantDatabase`.** A plain `DataSource` or repository on the superuser connection sees every tenant. Code review has to look for that, and cross-tenant jobs must say so by not using `TenantDatabase`.
- **Everything in a tenant transaction runs as the limited role**, so it only reaches what the role was granted. each table's migration grants it the table. The outbox schema is granted once, in `docker-compose.yml`, so a tenant transaction can publish an event (`EventPublisher.publish`) and record one in the inbox (`EventInbox.process`) atomically. The role can only read and insert there, and those tables have no `tenant_id`, so they are not isolated by tenant. Only `nest-transport` touches them.
- **Reads that cross tenants, such as attendees browsing published events, do not go through `TenantDatabase`.** The default policy hides a row from everyone but its tenant, and a request with no tenant cannot open a tenant transaction. Attendee-facing queries use plain repositories with explicit filters, as ADR 0003 describes. They run as the superuser, so no policy protects them.
- **One tenant can slow the others**, because they share tables, indexes and a server. Indexes should start with `tenant_id`, and the migration template creates one on it.
- **Backing up, restoring or deleting one tenant is a query, not a file.** Exporting a tenant for a customer or for data protection needs code.
- **The tenant header is a claim.** `@epita-adhd/nest-tenancy` only checks that `X-Tenant-Id` is a UUID. Until the gateway checks that the caller has a role in that tenant (ADR 0003), any caller can name any tenant on a route that uses `TenantDatabase`.

### If a tenant outgrows this

`tenant_id` is in every row, so one large tenant can later be copied to its own database and served by a service instance that has it as its only tenant. This is not something we plan for now.

## Action items

- [x] Create `@epita-adhd/nest-tenancy`: `TenantContext` and its middleware, `TenantDatabase` and `TenantScopedEntity`, with a [usage guide](../multi-tenancy/README.md) and a migration template.
- [x] Create the `passline_tenant` role in docker compose, not in code: `infra/postgres/create-tenant-role.sql` is mounted into every service database. The tests create it the same way.
- [x] Test isolation against Postgres 13 (the version in `docker-compose.yml`) connected as a superuser: reads, inserts, updates, deletes, rollback, and no tenant left on a pooled connection.
- [x] Let a tenant transaction publish events. The compose script creates the `nest_outbox` schema and grants `passline_tenant` `SELECT` and `INSERT` on every table, and `USAGE` on every sequence, that the service later creates in it (default privileges). It is created up front because `@nestjs/outbox` makes its tables when the service starts, after the service's own migrations. A test publishes an event and records an inbox entry in a tenant transaction, and checks that a rollback drops the event.
- [x] Create the identity tables: tenants, users and memberships (user, tenant, role). Users and the attendee data stay outside RLS. So do memberships, although they have a `tenant_id`: the auth code reads all the memberships of a user across tenants, before a tenant is chosen, which a tenant policy would hide. They have no policy and no grant to `passline_tenant`, and are read with a plain repository.
- [ ] In the gateway, refuse a request whose `X-Tenant-Id` is not in the token's memberships, before any handler runs (tracked in ADR 0003).
- [x] Add `@epita-adhd/nest-tenancy` to the backend `Dockerfile` build list when the first service depends on it (identity does).
