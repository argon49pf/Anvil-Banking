/**
 * Base error type for failures exposed by Anvil Platform packages.
 */
export class APError extends Error {
  /**
   * @param {string} message - A safe, human-readable error message.
   * @param {{ code?: string, cause?: unknown }} [options] - Stable error code and optional underlying cause.
   */
  constructor(message, { code = "AP_ERROR", cause } = {}) {
    super(message, { cause });
    this.name = "APError";
    this.code = code;
  }
}
