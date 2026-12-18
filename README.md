[![CI](https://github.com/epita-adhd/passline/actions/workflows/ci.yaml/badge.svg)](https://github.com/epita-adhd/passline/actions/workflows/ci.yaml)
[![Deploy](https://github.com/epita-adhd/passline/actions/workflows/deploy.yaml/badge.svg)](https://github.com/epita-adhd/passline/actions/workflows/deploy.yaml)
[![Website](https://img.shields.io/website?url=https%3A%2F%2Fpassline.online&label=passline.online)](https://passline.online)
![NestJS](https://img.shields.io/badge/NestJS-12-E0234E?logo=nestjs&logoColor=white)
![Conventional Commits](https://img.shields.io/badge/commits-conventional-FE5196?logo=conventionalcommits&logoColor=white)

# passline

## Contributors

<a href="https://github.com/epita-adhd/passline/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=epita-adhd/passline" alt="Contributors" />
</a>

## Running the app

Copy `.env.example` to `.env` and fill in the empty values, then:

```bash
docker compose up --build
```

Open http://localhost for the app, http://localhost/api/docs for the API docs and http://kibana.localhost for the logs.

`COMPOSE_PROFILES=core,observability` in `.env` starts the app (`core`) and ELK (`observability`). Set it to `core` to skip ELK, which needs about 3 GB of memory. If you see "no service selected", that line is missing.

## Developing the shared packages

The backend and frontend use the packages from this repo (`"*"` in their `package.json`), never the published versions. You don't need to publish or merge anything to try a package change in the apps.

The apps read each package's built output (`packages/*/dist`), so rebuild after a change:

```bash
npm run build:packages                   # build all packages once
npm run dev -w @epita-adhd/contracts     # or rebuild one package on every save
```

`docker compose up --build` builds the packages itself, so it always uses your latest package code.

Check a package before opening a PR:

```bash
npm run typecheck:packages
npm run test:packages
npm test -w @epita-adhd/nest-observability -- src/index.test.ts   # one package / one file
```

### Trying a package outside this repo

Every push to `dev` that changes a package publishes a prerelease under the `dev` tag. Only packages with a changeset are published. To use it in another project:

```bash
npm i @epita-adhd/contracts@dev
```

That project needs an `.npmrc` with `@epita-adhd:registry=https://npm.pkg.github.com` and a GitHub token with `read:packages`.

## Releasing the shared packages

Changes to `packages/*` need a changeset. Run this before you open your PR:

```bash
npx changeset
```

Pick the package(s), choose the bump (`patch` = fix, `minor` = new feature, `major` = breaking change), write a short summary, and commit the generated `.changeset/*.md` file with your code.

To preview the next release:

```bash
npx changeset status --since=main
```

### Important

- Never edit `version` or `CHANGELOG.md` by hand.
- Never run `npm run release` locally. Only GitHub Actions publishes.
- After your PR is merged, a `chore: version packages` PR is opened. Merge it to publish.
- No changeset needed for tests, CI or docs changes.

## Reading the logs

Every backend service writes one JSON line per log entry. `jq` makes them readable:

```bash
docker compose logs --no-log-prefix gateway | jq
```

To follow one user action through all services, search for its correlation ID. It is in the `X-Correlation-Id` header of every response, and in the body of every error:

```bash
docker compose logs --no-log-prefix | grep '^{.*<correlation-id>' | jq
```

How to write logs, and what must never be in them, is in the **Logging** note of [CLAUDE.md](./CLAUDE.md).

## Kibana

Open http://kibana.localhost and log in with your own Kibana account. Accounts are created by hand: log in as `elastic` (`ELASTIC_PASSWORD`), then Stack Management → Security → Users → Create user, role `editor`.

- Import the dashboard once: Stack Management → Saved objects → Import → `infra/elk/kibana-objects.ndjson`. Export it back there after a change.
- Follow a request: Discover → Open → **Follow a request**, replace `*` with the correlation ID.
- To stop ELK: `docker compose --profile observability stop`.
