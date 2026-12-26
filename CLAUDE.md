# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Passline is an event ticketing platform (EPITA capstone): a React 19 PWA in front of NestJS microservices. Attendees browse events, hold up to 6 tickets for 10 minutes, pay (fake payment) and keep QR tickets usable offline. Organizers manage venues, events and ticket categories (2FA required before publishing). Door staff scan QR codes and sync offline. Admins manage users. Real payments, native apps and multiple currencies are out of scope.

The repo is early scaffolding. The backend services are mostly Nest starters, `frontend/` is still the Vite template, and `api-client` is empty (`export {}`). Check what exists before assuming a feature is built.

## Layout

npm workspaces monorepo (Node 24): `frontend`, `backend`, `packages/*`. Install once from the root with `npm ci`; dependencies are hoisted to the root `node_modules`.

- `backend/` is a single Nest CLI monorepo (`nest-cli.json`, `monorepo: true`) with 7 apps in `backend/apps/`: `gateway`, `identity`, `catalog`, `booking`, `payments`, `ticketing`, `notifications`. Each app deploys as its own container and (except the gateway) owns its own Postgres database.
- `packages/*` are the shared packages, published to GitHub Packages. The npm scope is `@epita-adhd/*` (not `@passline/*` as the course brief says): `contracts` (shared zod schemas and types; error codes are planned. `src/` has one folder per service for what that service shares: `identity/` today, `catalog/`, `booking/` and so on when they need one. Inside it there is a subfolder per kind of file (`schemas/` today; add `dtos/`, `events/` and so on when there is something to put in them, no empty folders). What no single service owns stays in a folder per topic: `correlation/`, `errors/`, `events/` (the envelope and the event type names) and `tenancy/` (the tenant ID and its header). Each folder has an `index.ts` and is re-exported from `src/index.ts`, so consumers import from `@epita-adhd/contracts` only. Roles and permissions are code, not data: `identity/schemas/` has the `resource:action` permission list and which platform role and tenant role gets which, with `permissionsFor(platformRole, tenantRole, tenantStatus)`, so the gateway can work out what a user may do from the token and the tenant's status alone), `nest-observability` (health, correlation ID middleware and error filter; pino logger and Prometheus are planned), `nest-transport` (HTTP calls between services, and event messaging over RabbitMQ: publisher, transactional outbox, consumer inbox, ack interceptor, queue and dead-letter setup), `nest-tenancy` (multi-tenancy: tenant context from the `X-Tenant-Id` header, `TenantDatabase` for row-level security; ADRs 0002 and 0003, docs in `docs/multi-tenancy/`), `nest-auth` (verifies the access token cookie at the gateway with identity's public key, and sets and clears the auth cookies; ADR 0004), `api-client` (RTK Query base query, frontend only, planned).
- `infra/nginx/default.conf` is the reverse proxy and the only public entry point. It load-balances across the 2 `gateway` replicas (`deploy.replicas` in `docker-compose.yml`).

Planned but not yet present: Redis, ELK, Prometheus/Grafana, Verdaccio. The target architecture is: PWA, then nginx, then 2 gateway replicas (JWT check, Redis rate limits, correlation ID, 3 s timeout), then the domain services, which talk to each other through RabbitMQ events (transactional outbox and inbox, ADR 0001; saga in `booking`, planned).

## Commands

**Use Docker Compose as the default way to run and check the system.** The services, databases, nginx, gateway replicas and env wiring are all coupled through `docker-compose.yml`, so running a single app on its own with `npm run start:dev` is rarely useful. Reach for local npm commands mainly for lint, unit tests, typecheck and the shared packages.

Run from the repo root unless noted.

```bash
# Run everything (nginx :80: / -> frontend, /api/ -> gateways); needs .env (copy .env.example, set the DB passwords)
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
- **Docker.** `backend/Dockerfile` builds one image, `passline-backend`, that contains every app; each service in `docker-compose.yml` picks its own with `command: node dist/apps/<app>/main.js`. Only `gateway` has a `build` section, because several services building the same tag at once fail. The build context is the repo root. It builds only `contracts`, `nest-auth`, `nest-observability` and `nest-transport`. If the backend starts depending on another package, update the list in the Dockerfile. The gateway runs as 2 replicas of one service; nginx re-resolves the service name through Docker's DNS, so recreated replicas are picked up without restarting it.
- **Config.** All config comes from env vars. Each service reads `POSTGRES_HOST/PORT/USER/PASSWORD/DB` (compose maps them from the prefixed vars in `.env`, e.g. `IDENTITY_POSTGRES_HOST`). The gateway reaches services at `<NAME>_URL` and defaults to `http://<name>:3000` (`apps/gateway/src/status/services.ts`). `.env` is gitignored.
- **Database.** TypeORM with Postgres, `synchronize: false` and `migrationsRun: true`. Schema changes are migrations only. Register each new migration class in that app's `src/migrations/index.ts`. `typeorm-cli.config.ts` documents the migration CLI commands, which run inside the container.
- **Correlation ID and errors.** Every app imports `CorrelationModule` and `ErrorsModule`. The `X-Correlation-Id` header is reused if it is a UUID (otherwise generated), kept in `nestjs-cls`, returned in the response and included in every error body (RFC 9457 Problem Details). Health routes are exempt from the error filter.
- **API docs.** `setupApiDocs(app, '<service>')` (`backend/libs/api-docs`, imported as `@app/api-docs`) in each `main.ts` serves the OpenAPI document at `/docs/json`. The gateway serves the Swagger page at `/api/docs` and fetches the other services' documents. The `localOnly` middleware answers 404 unless the host is `localhost`, so the docs are never public; a route that forwards requests to the services must not expose their `/docs/json` either.
- **Calls between services** go through `ApiRequestService` (`ApiRequestModule` from `nest-transport`), not raw `fetch`: it forwards the correlation ID, times out after 3 s and rethrows failures as Nest HTTP exceptions.
- **Events (RabbitMQ).** ADR 0001. Every domain service imports `EventOutboxModule.register()` (`nest-transport`, built on `@nestjs/outbox`). Publish with `EventPublisher.publish(manager, event)` inside `dataSource.transaction(...)`: the event is saved in the service's own database (schema `nest_outbox`, migrated on start) and a relay sends it to the `passline.events` exchange after the commit, retrying when the broker does not confirm (20 attempts over about an hour, then it moves to the outbox dead letters and waits for a manual requeue; `OUTBOX_RELAY=off` disables the relay). Never call `ClientProxy.emit` directly: that is the dual write the outbox exists to avoid. Start consuming with `startEventConsumer(app, '<service>')` in `main.ts` (creates the service queue, its dead-letter queue and the shared unroutable queue, and applies `AckInterceptor` to every handler: acks after the handler, nacks to the dead-letter queue on error). Handle events with `@EventPattern` and `EventInbox.process(manager, consumerName, event, work)` inside a transaction, which skips an `eventId` already processed. An event published before any queue is bound for it lands in `passline.events.unroutable` (the exchange's alternate exchange) instead of being dropped. At-least-once delivery plus the inbox is what gives effectively-once handling.
- **Multi-tenancy.** ADR 0002: one schema per service shared by all tenants, isolated with Postgres row-level security. A tenant-scoped table has `tenant_id uuid NOT NULL`, protects it in its own migration with plain SQL (the template is in `docs/multi-tenancy/migrations.md`; the package deliberately has no migration helper, so a migration never depends on package code), and its entity extends `TenantScopedEntity`. Full usage guide: `docs/multi-tenancy/`. Use `uuid` primary keys (the migration grants the role the table, not sequences). Read and write it only through `TenantDatabase.transaction(manager => ...)` (import `CorrelationModule`, then `TenantDatabaseModule`, in the root module; `TenantContextModule` alone is enough for a service that only reads the tenant): it sets the tenant for the transaction and switches to the role `passline_tenant`, because the compose DB user is a superuser and a superuser ignores RLS. Compose creates that role (`infra/postgres/create-tenant-role.sql`, mounted into every `*-db` service through `configs:` in `docker-compose.yml`; it only runs on an empty data directory, so `docker compose down -v` after pulling it); migrations never create roles. The same script opens the `nest_outbox` schema to the role (read and insert only), so `EventPublisher.publish` and `EventInbox.process` work inside a tenant transaction with the same `manager`. Never query a tenant-scoped table with a plain `DataSource` or repository, with one exception: attendee requests have no tenant and never use `TenantDatabase`. Their reads across tenants (published events, a user's own bookings and tickets) use plain repositories in dedicated query providers with explicit filters on `published`, an active tenant and `user_id`, each tested; an attendee action on one tenant's data (book, cancel, pay) finds the tenant on the row it targets and runs `TenantContext.run(row.tenantId, () => tenantDatabase.transaction(...))`, never taking the tenant from the request. Leave `tenantId` unset when saving: the database fills it in. ADR 0003 (planned, not built yet): the gateway checks the JWT, `X-Tenant-Id` against the token's memberships, and the status of the user and the tenant (a Redis map of non-active tenants and suspended users, reloaded from identity when missing), strips client identity headers and sets the verified ones; until it exists `X-Tenant-Id` is only a claim. A tenant's status is checked explicitly by catalog and booking, never by a policy. Domain terms are in `GLOSSARY.md`. Tests that need Postgres use `@testcontainers/postgresql` (needs Docker).
- **Authentication.** ADR 0004. Identity is the only service that signs an access token (ES256, private key from `JWT_PRIVATE_KEY_FILE`, a Compose secret mounted only in `identity`). The gateway checks it with the public key (`JWT_PUBLIC_KEY_FILE`) through `AccessTokenAuthModule` from `nest-auth`, which guards every route except `/health`, `/status`, `/docs` and `/auth/login|refresh|logout`. Run `scripts/generate-jwt-keys.sh` once before `docker compose up` (it writes the git-ignored `secrets/`). The tokens live in HttpOnly cookies that **the gateway** sets: identity's `/auth/*` routes are internal and return tokens as JSON, and a browser never sees one. `JWT_ACCESS_TOKEN_TTL` (default `15m`, read by identity) sets the access token lifetime; `AUTH_COOKIE_SECURE=false` allows plain http (Compose does); `CSRF_TRUSTED_ORIGINS` lists extra origins for the gateway's CSRF check (`app.enableCsrfProtection`, which must run before any `app.use()`). The refresh token is single use and stored in identity's database; a frontend that refreshes from several tabs must serialize it. `@nestjs/authentication` is ESM-only: it works through `require()` on Node 24 and Jest, and in packages declare it as a peer dependency. In `nest-auth` tests, mint tokens with the library's `JwtSigner` and keys made at runtime, never PEMs in git.
- **Health.** `HealthModule.forRoot()` from `nest-observability` exposes `/health/live` (no dependency checks) and `/health/ready` (pings the service DB; the gateway passes `{ database: false }`). Readiness must never depend on downstream services. The gateway's `/status` endpoint aggregates the other services' `/health/ready` for that reason instead.
- **Stale references.** `backend/tsconfig.json` references a nonexistent `apps/backend`, and the `start:prod` script points at `dist/apps/backend/main`. The real output is `dist/apps/<app>/main.js`.
