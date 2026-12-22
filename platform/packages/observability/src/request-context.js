import { randomUUID } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Create request ID context that follows asynchronous work.
 */
export function createRequestContext() {
  const storage = new AsyncLocalStorage();

  return Object.freeze({
    /** Return the active request ID, if called inside run(). */
    getRequestId() {
      return storage.getStore()?.requestId;
    },

    /** Run a callback with a generated or supplied request ID. */
    run(callback, requestId = randomUUID()) {
      if (typeof callback !== "function") {
        throw new TypeError("Request context callback must be a function.");
      }
      if (typeof requestId !== "string" || requestId.trim().length === 0) {
        throw new TypeError("Request ID must be a non-blank string.");
      }

      return storage.run({ requestId }, callback);
    },
  });
}
