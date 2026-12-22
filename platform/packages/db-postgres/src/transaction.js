/**
 * Run a callback on one checked-out client inside a transaction.
 * @param {{ connect: () => Promise<{ query: Function, release: () => void }> }} pool
 * @param {(client: { query: Function }) => unknown | Promise<unknown>} callback
 */
export async function withTransaction(pool, callback) {
  if (!pool || typeof pool.connect !== "function") {
    throw new TypeError("A PostgreSQL pool with connect() is required.");
  }
  if (typeof callback !== "function") {
    throw new TypeError("Transaction callback must be a function.");
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      const failure = new Error(
        "Transaction failed and rollback also failed.",
        { cause: error },
      );
      failure.rollbackError = rollbackError;
      throw failure;
    }
    throw error;
  } finally {
    client.release();
  }
}
