# passline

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
