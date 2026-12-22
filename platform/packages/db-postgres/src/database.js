import pg from "pg";
import { withTransaction } from "./transaction.js";

const { Pool } = pg;

/**
 * Create a PostgreSQL pool with lifecycle and readiness helpers.
 * @param {{ connectionString: string, max?: number, connectionTimeoutMillis?: number, queryTimeoutMillis?: number, onPoolError?: (error: Error) => void }} options
 */
export function createPostgresDatabase({
  connectionString,
  max = 10,
  connectionTimeoutMillis = 1000,
  queryTimeoutMillis = 1500,
  onPoolError = () => {},
}) {
  if (typeof connectionString !== "string" || connectionString.trim() === "") {
    throw new TypeError("A non-blank PostgreSQL connectionString is required.");
  }
  if (typeof onPoolError !== "function") {
    throw new TypeError("onPoolError must be a function.");
  }

  const pool = new Pool({
    connectionString,
    max,
    connectionTimeoutMillis,
    query_timeout: queryTimeoutMillis,
  });
  let started = false;
  let stopped = false;

  pool.on("error", (error) => onPoolError(error));

  return Object.freeze({
    async start() {
      if (stopped) {
        throw new Error("Cannot start a stopped PostgreSQL database pool.");
      }
      try {
        await pool.query("SELECT 1");
        started = true;
      } catch (error) {
        stopped = true;
        try {
          await pool.end();
        } catch (cleanupError) {
          const failure = new Error(
            "PostgreSQL startup and pool cleanup both failed.",
            { cause: error },
          );
          failure.cleanupError = cleanupError;
          throw failure;
        }
        throw error;
      }
    },

    async stop() {
      if (stopped) return;
      stopped = true;
      started = false;
      await pool.end();
    },

    async isReady() {
      if (!started || stopped) return false;
      try {
        await pool.query("SELECT 1");
        return true;
      } catch {
        return false;
      }
    },

    query(text, values) {
      if (!started || stopped) {
        throw new Error("PostgreSQL database pool is not running.");
      }
      return pool.query(text, values);
    },

    transaction(callback) {
      if (!started || stopped) {
        throw new Error("PostgreSQL database pool is not running.");
      }
      return withTransaction(pool, callback);
    },
  });
}
