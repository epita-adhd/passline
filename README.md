# passline

## API docs (Swagger)

Run `docker compose up --build`, then open http://localhost/api/docs. Pick a service in the dropdown at the top right. New endpoints show up on their own.

The docs only open through `localhost`. On the public site they answer 404.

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
