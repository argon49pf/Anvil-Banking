import pino from "pino";

/**
 * Create a Pino logger that includes the active request ID in each log record.
 * @param {{ name: string, level?: string, requestContext?: { getRequestId: () => string | undefined } }} options
 */
export function createLogger({ name, level = "info", requestContext }) {
  if (typeof name !== "string" || name.trim().length === 0) {
    throw new TypeError("Logger name must be a non-blank string.");
  }

  return pino({
    name,
    level,
    mixin() {
      const requestId = requestContext?.getRequestId();
      return requestId === undefined ? {} : { requestId };
    },
  });
}
