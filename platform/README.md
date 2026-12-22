# Anvil Platform packages

This project uses the `core`, `db-postgres`, `http-express`, and `observability` packages from [Anvil-Platform](https://github.com/argon49pf/Anvil-Platform), pinned from commit `b09a4f3844fc69621fa24e877ea2c8b8d4a3e0f1`.

The package source is kept here so this banking app can install and run without a second checkout. Package APIs are consumed through the local `file:` dependencies in the root `package.json`. Banking routes, authentication, database schema, and migration ownership remain in this application.

Anvil Banking requires Node.js 24 or newer. Database timeouts can be tuned with `DB_CONNECTION_TIMEOUT_MS` (default `5000`) and `DB_QUERY_TIMEOUT_MS` (default `60000`). Both settings must be positive integers.

To update these packages, copy the desired package directories from the platform repository, review their changelogs and API guides, then run `npm install` to refresh the lockfile.
