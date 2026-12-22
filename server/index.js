require("dotenv").config();

const { initializeTables } = require("./schema");
const { setDatabase } = require("./db");
const { setLogger } = require("./logger");

let logger;

function databaseConnectionString() {
  if (process.env.DATABASE_URL?.trim()) return process.env.DATABASE_URL;
  const { DB_HOST, DB_NAME, DB_USER, DB_PASSWORD } = process.env;
  if (!DB_HOST || !DB_NAME || !DB_USER || !DB_PASSWORD) {
    throw new Error("Set DATABASE_URL or DB_HOST, DB_NAME, DB_USER, and DB_PASSWORD.");
  }
  const port = process.env.DB_PORT || "5432";
  return `postgresql://${encodeURIComponent(DB_USER)}:${encodeURIComponent(DB_PASSWORD)}@${DB_HOST}:${port}/${encodeURIComponent(DB_NAME)}`;
}

function positiveIntegerSetting(name, defaultValue) {
  const rawValue = process.env[name];
  if (rawValue === undefined) return defaultValue;
  if (!/^\d+$/.test(rawValue)) {
    throw new Error(`${name} must be a positive integer.`);
  }
  const value = Number(rawValue);
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return value;
}

async function main() {
  const [core, postgres, http, observability] = await Promise.all([
    import("@anvil-platform/core"),
    import("@anvil-platform/db-postgres"),
    import("@anvil-platform/http-express"),
    import("@anvil-platform/observability"),
  ]);
  const requestContext = observability.createRequestContext();
  logger = observability.createLogger({ name: "anvil-banking", requestContext });
  setLogger(logger);
  const database = postgres.createPostgresDatabase({
    connectionString: databaseConnectionString(),
    connectionTimeoutMillis: positiveIntegerSetting("DB_CONNECTION_TIMEOUT_MS", 5000),
    queryTimeoutMillis: positiveIntegerSetting("DB_QUERY_TIMEOUT_MS", 60000),
    onPoolError: (error) => logger.error({ err: error }, "Database pool error"),
  });
  setDatabase(database);

  let server;
  const lifecycle = core.createLifecycle([
    database,
    {
      async start() {
        await initializeTables();
        const app = require("./app")({
          requestContext,
          createHttpApp: http.createHttpApp,
          createErrorHandler: http.createErrorHandler,
          createNotFoundHandler: http.createNotFoundHandler,
          logger,
        });
        const port = Number(process.env.PORT || 3000);
        server = await new Promise((resolve, reject) => {
          const httpServer = app.listen(port, () => resolve(httpServer));
          httpServer.once("error", reject);
        });
        logger.info({ port }, "Anvil Banking server started");
      },
      async stop() {
        if (server) {
          await new Promise((resolve, reject) => {
            server.close((error) => (error ? reject(error) : resolve()));
          });
        }
      },
    },
  ]);

  await lifecycle.start();
  const shutdown = async () => {
    try {
      await lifecycle.stop();
    } catch (error) {
      logger.error({ err: error }, "Anvil Banking shutdown failed");
      process.exitCode = 1;
    }
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

main().catch((error) => {
  if (logger) {
    logger.error(
      {
        err: error,
        causeMessage: error.cause?.message,
        causeStack: error.cause?.stack,
      },
      "Could not start Anvil Banking",
    );
  } else {
    console.error("Could not start Anvil Banking:", error);
  }
  process.exitCode = 1;
});
