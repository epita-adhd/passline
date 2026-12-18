# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Passline is an event ticketing platform (EPITA capstone): a React 19 PWA in front of NestJS microservices. Attendees browse events, hold up to 6 tickets for 10 minutes, pay (fake payment) and keep QR tickets usable offline. Organizers manage venues, events and ticket categories (2FA required before publishing). Door staff scan QR codes and sync offline. Admins manage users. Real payments, native apps and multiple currencies are out of scope.

The repo is early scaffolding. The backend services are mostly Nest starters, `frontend/` is still the Vite template, and `nest-auth` and `api-client` are empty (`export {}`). Check what exists before assuming a feature is built.

## Layout

npm workspaces monorepo (Node 24): `frontend`, `backend`, `packages/*`. Install once from the root with `npm ci`; dependencies are hoisted to the root `node_modules`.

- `backend/` is a single Nest CLI monorepo (`nest-cli.json`, `monorepo: true`) with 7 apps in `backend/apps/`: `gateway`, `identity`, `catalog`, `booking`, `payments`, `ticketing`, `notifications`. Each app deploys as its own container and (except the gateway) owns its own Postgres database.
- `packages/*` are the shared packages, published to GitHub Packages. The npm scope is `@epita-adhd/*` (not `@passline/*` as the course brief says): `contracts` (the correlation ID definition and the error response type today, one folder per topic in `src/`; DTOs, event types, more zod schemas and error codes are planned), `nest-observability` (health, correlation ID middleware, error filter and JSON logger; Prometheus is planned), `nest-transport` (HTTP calls between services, and event messaging over RabbitMQ: publisher, transactional outbox, consumer inbox, ack interceptor, queue and dead-letter setup), `nest-tenancy` (multi-tenancy: tenant context from the `X-Tenant-Id` header, `TenantDatabase` for row-level security; ADR 0002, docs in `docs/multi-tenancy/`), `nest-auth` (guards and decorators, planned), `api-client` (RTK Query base query, frontend only, planned).
- `infra/nginx/default.conf` is the reverse proxy and the only public entry point. It load-balances across the 2 `gateway` replicas (`deploy.replicas` in `docker-compose.yml`).

- `infra/elk/` is the log stack (profile `observability`): Filebeat and Logstash configs, `setup.ts` (run once per `up` by `elk-setup`), and the exported Kibana dashboard.

Planned but not yet present: Redis, Prometheus/Grafana, Verdaccio. The target architecture is: PWA, then nginx, then 2 gateway replicas (JWT check, Redis rate limits, correlation ID, 3 s timeout), then the domain services, which talk to each other through RabbitMQ events (transactional outbox and inbox, ADR 0001; saga in `booking`, planned).

## Commands

**Use Docker Compose as the default way to run and check the system.** The services, databases, nginx, gateway replicas and env wiring are all coupled through `docker-compose.yml`, so running a single app on its own with `npm run start:dev` is rarely useful. Reach for local npm commands mainly for lint, unit tests, typecheck and the shared packages.

Run from the repo root unless noted.

```bash
# Run everything (nginx :80: / -> frontend, /api/ -> gateways); needs .env (copy .env.example, set the DB passwords)
# Every service has a profile: `core` (the app) or `observability` (ELK, Kibana at kibana.localhost). COMPOSE_PROFILES=core,observability in .env starts both; without it, compose says "no service selected"
docker compose up --build
docker compose up --build gateway identity     # rebuild and start some services (only `gateway` builds the shared backend image, so always name it)
docker compose logs -f gateway identity      # follow logs
docker compose ps                              # which services are up
docker compose exec identity <cmd>             # run a command in a service (e.g. TypeORM migration CLI)
docker compose down                            # add -v to also drop the Postgres data
curl localhost/api/status                      # through nginx: gateway reports which services are ready

# Shared packages (build before the backend or frontend can consume them)
npm run build:packages
npm run typecheck:packages
npm run test:packages                          # vitest
npm test -w @epita-adhd/nest-observability -- src/index.test.ts   # one package / one file

# Backend (cd backend)
npm run build -- identity                      # build one app; with no name it builds gateway
npm run start:dev -- identity                  # watch mode for one app (needs its POSTGRES_* env)
npm test                                       # all unit tests (*.spec.ts, jest + ts-jest)
npm test -- apps/gateway/src/status/status.service.spec.ts   # one file
npm test -- -t "name of test"                  # one test by name
npm run test:e2e                               # only gateway + identity e2e projects are wired in

# Lint / format
npm run lint:backend                           # oxlint --type-aware
npm run lint:frontend                          # eslint
npm run format                                 # prettier --write .
npm run secretlint

# Frontend
npm run dev -w frontend
npm run build -w frontend                      # tsc -b && vite build
```

Backend tests use `node --experimental-vm-modules` through the `npm test` script. Don't call `jest` directly.

CI (`.github/workflows/ci.yaml`) runs secretlint, yamllint, frontend ESLint, backend oxlint, then package build, typecheck and tests. It builds every backend app (the list comes from `nest-cli.json`) and runs the backend tests, builds the frontend (`tsc -b && vite build`), and builds the backend and frontend Docker images without pushing. `deploy.yaml` runs CI on pushes to `main`, then pushes both images to GHCR.

## Conventions enforced by hooks

- **Never commit or push on your own.** Leave changes in the working tree and let the user decide when to commit. Only run `git commit` or `git push` when explicitly asked, and then use a plain Conventional Commit message with no `Co-Authored-By` trailer.
- Husky `commit-msg` runs commitlint with Conventional Commits (`feat`, `fix`, `chore`, `refactor`, and so on). Husky `pre-commit` blocks any `.env*` file other than `.env.example`, then runs lint-staged (secretlint, eslint or oxlint, prettier). Prettier config is in `.prettierrc.json`. YAML is also run through yamllint.
- Any change to `packages/*` needs a changeset (`npx changeset`). Never edit package `version` or `CHANGELOG.md` by hand, and never run `npm run release` locally. Only GitHub Actions publishes (it opens a `chore: version packages` PR on `main`). Pushes to `dev` that touch `packages/` or `.changeset/` publish prerelease versions under the `dev` tag (`npm i @epita-adhd/contracts@dev`), so packages can be tried without merging to `main`. Tests, CI and docs changes need no changeset.
- Packages are built with tsup to ESM, CJS and `.d.ts` (`exports` map in each `package.json`). Declare `@nestjs/*`, `reflect-metadata`, `rxjs` and `react` as `peerDependencies`, never as `dependencies`. Otherwise the consumer ends up with two copies of Nest and DI breaks.
- `backend/AGENTS.md` says the installed NestJS is v12, which is newer than most training data. It points to https://docs.nestjs.com/llms.txt and to the first-party Nest packages (`@nestjs/outbox`, `@nestjs/idempotency`, `@nestjs/resilience`, `@nestjs/throttler`, and others). Check those before adding a library or writing your own. Zod works through `StandardSchemaValidationPipe`.

## Backend architecture notes

- **Bundling.** Nest builds with rspack (`backend/rspack.config.js`). All `node_modules` are externals and are loaded from the root `node_modules` at runtime. `@epita-adhd/*` workspace packages are bundled, so rebuild the packages (`npm run build:packages`) after changing one. Don't change the externals logic: mixing bundled and external copies of `@nestjs/core` breaks DI.
- **Docker.** `backend/Dockerfile` builds one image, `passline-backend`, that contains every app; each service in `docker-compose.yml` picks its own with `command: node dist/apps/<app>/main.js`. Only `gateway` has a `build` section, because several services building the same tag at once fail. The build context is the repo root. It builds only `contracts`, `nest-auth`, `nest-observability`, `nest-transport` and `nest-tenancy`. If the backend starts depending on another package, update the list in the Dockerfile. The gateway runs as 2 replicas of one service; nginx re-resolves the service name through Docker's DNS, so recreated replicas are picked up without restarting it.
- **Config.** All config comes from env vars. Each service reads `POSTGRES_HOST/PORT/USER/PASSWORD/DB` (compose maps them from the prefixed vars in `.env`, e.g. `IDENTITY_POSTGRES_HOST`). The gateway reaches services at `<NAME>_URL` and defaults to `http://<name>:3000` (`apps/gateway/src/status/services.ts`). `.env` is gitignored.
- **Database.** TypeORM with Postgres, `synchronize: false` and `migrationsRun: true`. Schema changes are migrations only. Register each new migration class in that app's `src/migrations/index.ts`. `typeorm-cli.config.ts` documents the migration CLI commands, which run inside the container.
- **Correlation ID and errors.** Every app imports `CorrelationModule` and `ErrorsModule`. The `X-Correlation-Id` header is reused if it is a UUID (otherwise generated), kept in `nestjs-cls`, returned in the response and included in every error body (RFC 9457 Problem Details). Health routes are exempt from the error filter.
- **Logging.** Every app imports `LoggingModule.forRoot({ service: '<name>' })` (pino, through `nestjs-pino`), and its `main.ts` creates the app with `bufferLogs: true`, then calls `app.useLogger(app.get(Logger))` with the `Logger` of `nestjs-pino`, and ends with `void bootstrap().catch(exitOnStartupError)` (`nest-observability`), so a failed start is JSON too. Everywhere else use Nest's own `Logger`. `TypeOrmModule.forRoot` gets `logger: new TypeOrmLogger()` (`nest-observability`), since TypeORM prints plain text by default. Each entry is one JSON line on stdout, with `correlationId`, `causationId`, `tenantId` and `userId` added automatically, so never write them in the message. Put extra fields in an object first: `this.logger.log({ holdId }, 'Hold created')`, and an error as `{ err }` (`error('message', error)` loses the error, and one nested deeper, like `{ details: { err } }`, shows the values of a failed query). Log chosen fields (`{ userId: user.id }`), never a whole object (`user`), and never put a secret in a message or a URL path: secrets are hidden by field name only (`logging/sensitive-fields.ts`, where a new kind of secret must be added), as a safety net. Email addresses are masked everywhere. Requests and events get their own line; headers, bodies, query strings and event payloads are never logged.
- **ELK.** Filebeat reads only containers labelled `co.elastic.logs/enabled: 'true'` (the 7 Nest services, through the `x-backend` anchor), so nginx, Postgres and RabbitMQ stay out. Logstash keeps the JSON fields and writes to the data stream `logs-passline-default` (7 days). Field types are fixed in the index template in `infra/elk/setup.ts`: text is stored as exact values by default, so a new field that needs another type (a number, searchable text) goes there. Never log one field as an object in one place and a plain value in another: Elasticsearch rejects the line and it is lost. A plain-text line on stderr gets `level: error`. The Kibana dashboard is made by hand and exported to `infra/elk/kibana-objects.ndjson`; that file is the truth, not the Kibana volume.
- **API docs.** `setupApiDocs(app, '<service>')` (`backend/libs/api-docs`, imported as `@app/api-docs`) in each `main.ts` serves the OpenAPI document at `/docs/json`. The gateway serves the Swagger page at `/api/docs` and fetches the other services' documents. The `localOnly` middleware answers 404 unless the host is `localhost`, so the docs are never public; a route that forwards requests to the services must not expose their `/docs/json` either.
- **Calls between services** go through `ApiRequestService` (`ApiRequestModule` from `nest-transport`), not raw `fetch`: it forwards the correlation ID and the tenant, times out after 3 s and rethrows failures as Nest HTTP exceptions.
- **Events (RabbitMQ).** ADR 0001. Every domain service imports `EventOutboxModule.register()` (`nest-transport`, built on `@nestjs/outbox`). Publish with `EventPublisher.publish(manager, event)` inside `dataSource.transaction(...)`: the event is saved in the service's own database (schema `nest_outbox`, migrated on start) and a relay sends it to the `passline.events` exchange after the commit, retrying when the broker does not confirm (20 attempts over about an hour, then it moves to the outbox dead letters and waits for a manual requeue; `OUTBOX_RELAY=off` disables the relay). Never call `ClientProxy.emit` directly: that is the dual write the outbox exists to avoid. Start consuming with `startEventConsumer(app, '<service>')` in `main.ts` (creates the service queue, its dead-letter queue and the shared unroutable queue, and applies `AckInterceptor` to every handler: acks after the handler, nacks to the dead-letter queue on error). Handlers run with the correlation ID, causation ID and tenant (`payload.tenantId`) of their event, so logs, published events and `TenantDatabase` use them without passing them. Handle events with `@EventPattern` and `EventInbox.process(manager, consumerName, event, work)` inside a transaction, which skips an `eventId` already processed. An event published before any queue is bound for it lands in `passline.events.unroutable` (the exchange's alternate exchange) instead of being dropped. At-least-once delivery plus the inbox is what gives effectively-once handling.
- **Multi-tenancy.** ADR 0002: one schema per service shared by all tenants, isolated with Postgres row-level security. A tenant-scoped table has `tenant_id uuid NOT NULL`, protects it in its own migration with plain SQL (the template is in `docs/multi-tenancy/migrations.md`; the package deliberately has no migration helper, so a migration never depends on package code), and its entity extends `TenantScopedEntity`. Full usage guide: `docs/multi-tenancy/`. Use `uuid` primary keys (the migration grants the role the table, not sequences). Read and write it only through `TenantDatabase.transaction(manager => ...)` (import `CorrelationModule`, then `TenantDatabaseModule`, in the root module; `TenantContextModule` alone is enough for a service that only reads the tenant): it sets the tenant for the transaction and switches to the role `passline_tenant`, because the compose DB user is a superuser and a superuser ignores RLS. Compose creates that role (`infra/postgres/create-tenant-role.sql`, mounted into every `*-db` service through `configs:` in `docker-compose.yml`; it only runs on an empty data directory, so `docker compose down -v` after pulling it); migrations never create roles. The same script opens the `nest_outbox` schema to the role (read and insert only), so `EventPublisher.publish` and `EventInbox.process` work inside a tenant transaction with the same `manager`. Never query a tenant-scoped table with a plain `DataSource` or repository. Leave `tenantId` unset when saving: the database fills it in. `X-Tenant-Id` is only a claim until the `nest-auth` guard checks the caller's role in that tenant. Tests that need Postgres use `@testcontainers/postgresql` (needs Docker).
- **Health.** `HealthModule.forRoot()` from `nest-observability` exposes `/health/live` (no dependency checks) and `/health/ready` (pings the service DB; the gateway passes `{ database: false }`). Readiness must never depend on downstream services. The gateway's `/status` endpoint aggregates the other services' `/health/ready` for that reason instead.
- **Stale references.** `backend/tsconfig.json` references a nonexistent `apps/backend`, and the `start:prod` script points at `dist/apps/backend/main`. The real output is `dist/apps/<app>/main.js`.
