# `@anvil-platform/db-postgres`

Optional PostgreSQL pool and transaction utilities for Node.js apps. It declares Node.js `>=24` and depends on `pg` `^8.23.1`; no PostgreSQL server version range is currently declared.

## Local installation

The package is private and intended for local workspace or `file:` use. See the [local consumer guide](../../docs/local-consumer-guide.md).

## Public API

```js
import { createPostgresDatabase } from "@anvil-platform/db-postgres";

const database = createPostgresDatabase({
  connectionString: process.env.DATABASE_URL,
});

await database.start();
try {
  const result = await database.transaction((client) =>
    client.query("SELECT $1::text AS value", ["example"]),
  );
  console.log(result.rows[0].value);
} finally {
  await database.stop();
}
```

`createPostgresDatabase(options)` returns `start()`, `stop()`, `isReady()`, `query(text, values)`, and `transaction(callback)`. Options are `connectionString` (required), `max` (default `10`), `connectionTimeoutMillis` (default `1000`), `queryTimeoutMillis` (default `1500`), and `onPoolError` (optional callback). `withTransaction(pool, callback)` is also exported for a pool-compatible object.

Apps provide connection configuration, repositories, SQL, schema ownership, and migrations. Use parameterized SQL for external values; AP does not run migrations on install. See the [PostgreSQL API guide](../../docs/architecture/db-postgres-api.md).
