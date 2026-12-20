# Tenant-scoped tables

A table belongs to a tenant when each of its rows does. Events, venues and ticket categories do, and so do the bookings and tickets made for them: they keep the tenant of their event, so its organizer can read them. Users and data only the attendee uses (such as push subscriptions) do not: they stay platform-wide, with no `tenant_id` and no policy.

A table is protected by its migration, in plain SQL. The package gives you no helper for it on purpose: a migration is a record of what the schema was, and it must not change behavior when a package is updated. Copy the template.

## The migration

This is the migration the package's own tests run (`tenant-database.test.ts`). Replace `notes` with your table name. A new table starts from this:

```ts
export class CreateVenues1700000000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(
      `CREATE TABLE venues (
         id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
         -- filled in from the active tenant when the code leaves it out
         tenant_id uuid NOT NULL DEFAULT NULLIF(current_setting('app.tenant_id', true), '')::uuid,
         name text NOT NULL
       )`
    );
    await queryRunner.query(`CREATE INDEX venues_tenant_id_idx ON venues (tenant_id)`);
    await queryRunner.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON venues TO passline_tenant`);
    await queryRunner.query(`ALTER TABLE venues ENABLE ROW LEVEL SECURITY`);
    await queryRunner.query(`ALTER TABLE venues FORCE ROW LEVEL SECURITY`);
    await queryRunner.query(
      `CREATE POLICY tenant_isolation ON venues
         USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)`
    );
  }

  async down(queryRunner: QueryRunner) {
    // Dropping the table drops its policy, index and grants with it
    await queryRunner.query('DROP TABLE venues');
  }
}
```

Register it in the service's `src/migrations/index.ts`, as any other migration.

### What each statement is for

| Statement                                           | Why                                                                                                                                                 |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tenant_id uuid NOT NULL DEFAULT NULLIF(...)::uuid` | A new row gets the active tenant by itself, so code cannot forget it or get it wrong.                                                               |
| `CREATE INDEX ... (tenant_id)`                      | Every query on the table is filtered by tenant.                                                                                                     |
| `GRANT ... TO passline_tenant`                      | Tenant transactions run as this role, which has no rights by default. Grant only what the table needs.                                              |
| `ENABLE ROW LEVEL SECURITY`                         | Turns the policies on. Without it the policy below does nothing.                                                                                    |
| `FORCE ROW LEVEL SECURITY`                          | Applies the policy to the table's owner too, which would otherwise bypass it.                                                                       |
| `CREATE POLICY tenant_isolation ... USING (...)`    | The rule itself. With no `WITH CHECK` clause, Postgres applies it to inserted and updated rows as well, so a row cannot be moved to another tenant. |

### Why the tenant expression has a `NULLIF`

`current_setting('app.tenant_id', true)` is `NULL` on a connection that never served a tenant, but `''` (an empty string) on one that did, once its transaction has ended. `''::uuid` is an error. `NULLIF(..., '')` turns both into `NULL`, which matches no row. Use the whole expression, in both places.

## The entity

```ts
@Entity('venues')
export class VenueEntity extends TenantScopedEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  name!: string;
}
```

`TenantScopedEntity` adds `tenantId` (the `tenant_id` column), declared with the same default as the migration, so TypeORM returns it after an insert. It cannot be changed by an update. Leave it unset when saving.

## Things that need more than the template

**Unique constraints and indexes: put `tenant_id` first.** Postgres checks them across all rows, including other tenants' rows that the policy hides. `UNIQUE (name)` would make a second tenant fail to use a name the first one has, and would tell it the name exists. Use `UNIQUE (tenant_id, name)`.

**Foreign keys between tenant-scoped tables: include `tenant_id`.** Postgres checks a foreign key without applying row-level security, so a plain `venue_id uuid REFERENCES venues (id)` accepts the id of another tenant's venue. To rule it out, give the parent `UNIQUE (tenant_id, id)` and reference both columns: `FOREIGN KEY (tenant_id, venue_id) REFERENCES venues (tenant_id, id)`. See the [Postgres documentation](https://www.postgresql.org/docs/current/ddl-rowsecurity.html), which says these checks always bypass row-level security.

**Rows other tenants must read, such as published events that attendees browse.** Do not add a policy for them. Attendee requests have no tenant, so they cannot use `TenantDatabase`, and a policy only applies to the `passline_tenant` role. Attendees read these rows through plain repositories with explicit filters, as described in [Who the tenant is](./resolution.md#attendees-and-requests-with-no-tenant). A table needs nothing extra in its migration for that.

**A table that is not tenant-scoped** (users, push subscriptions): none of the above. No `tenant_id`, no policy, and use a plain repository.

**A table that points to a tenant but is read across tenants** (identity's `memberships`: which tenants a user belongs to, and with which role). It has a `tenant_id` column, but the default policy would hide every row when the auth code looks up a user's memberships, since no tenant is chosen yet. So treat it like a table that is not tenant-scoped: no policy, no grant to `passline_tenant`, a plain repository, and an entity that does not extend `TenantScopedEntity`. Its `tenant_id` is a normal foreign key, with `tenant_id` first in its unique constraint.

## Changing the rule later

The policy lives in the migration that created it. To change it, add a new migration that drops and recreates the policy (`DROP POLICY tenant_isolation ON venues;` then `CREATE POLICY ...`). Never edit a migration that has already run anywhere.
