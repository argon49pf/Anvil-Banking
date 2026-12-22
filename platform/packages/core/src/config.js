import { APError } from "./errors.js";

/**
 * Return a required configuration value when it is a non-blank string.
 *
 * @param {string} name - The configuration setting name, used in error messages.
 * @param {unknown} value - The value to validate.
 * @returns {string} The original value, unchanged.
 * @throws {APError} If the value is not a string or contains only whitespace.
 */
export function requireConfigString(name, value) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new APError(
      `Configuration value "${name}" must be a non-empty string.`,
      {
        code: "AP_CONFIG_INVALID",
      },
    );
  }

  return value;
}
