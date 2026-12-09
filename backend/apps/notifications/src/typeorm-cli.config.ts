import { DataSource } from 'typeorm';
import { migrations } from './migrations';

// Used by the TypeORM CLI, run INSIDE the notifications container, where docker compose
// already provides the POSTGRES_* variables (no .env file is loaded here).
//
// The app itself applies pending migrations on boot (migrationsRun in notifications.module.ts),
// so this file is only needed for reverting and inspecting migrations.
export default new DataSource({
  type: 'postgres',
  host: process.env.POSTGRES_HOST,
  port: +process.env.POSTGRES_PORT!,
  username: process.env.POSTGRES_USER,
  password: process.env.POSTGRES_PASSWORD,
  database: process.env.POSTGRES_DB,
  migrations,
});

/** MIGRATIONS CLI (run from the repo root, against the running container) */

// The app is bundled by rspack, so this file is not in dist/. The CLI runs the
// TypeScript source directly with ts-node (the image keeps source + dev dependencies).

// Revert the last applied migration
// docker compose exec notifications npx typeorm-ts-node-commonjs migration:revert -d apps/notifications/src/typeorm-cli.config.ts

// List migrations and whether they have been applied
// docker compose exec notifications npx typeorm-ts-node-commonjs migration:show -d apps/notifications/src/typeorm-cli.config.ts

// Create an empty migration (does not need a database, run it on your machine from backend/)
// npx typeorm migration:create apps/notifications/src/migrations/<Name>
// then register the class in apps/notifications/src/migrations/index.ts
