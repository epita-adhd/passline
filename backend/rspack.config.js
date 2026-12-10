const nodeExternals = require('webpack-node-externals');

/**
 * Nest's default externals read `./node_modules` relative to backend/, but npm
 * workspaces hoist every dependency to the repo root, so that folder doesn't
 * exist and nothing was ever treated as external: rspack bundled all of
 * node_modules, including optional code paths that can't be bundled (e.g.
 * @nestjs/terminus lazily importing @nestjs/mongoose, or using import.meta).
 *
 * Dependencies are external and load from the root node_modules at runtime
 * (the Docker image has the full install), so each package, notably
 * @nestjs/core, exists once. Mixing bundled and external copies of the same
 * package breaks Nest's dependency injection.
 * Workspace libraries (@epita-adhd/*) are still bundled.
 */
module.exports = () => ({
  externals: [
    nodeExternals({
      modulesDir: require('node:path').resolve(__dirname, '../node_modules'),
      allowlist: [/^@epita-adhd\//],
    }),
  ],
});
