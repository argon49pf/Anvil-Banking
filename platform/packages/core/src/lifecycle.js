import { APError } from "./errors.js";

/**
 * Create a one-shot lifecycle coordinator for application components.
 *
 * @param {Array<{ start: () => unknown | Promise<unknown>, stop: () => unknown | Promise<unknown> }>} components
 *   Components in startup dependency order.
 * @returns {{ start: () => Promise<void>, stop: () => Promise<void> }} Lifecycle controls.
 */
export function createLifecycle(components) {
  if (!Array.isArray(components)) {
    throw new TypeError("Lifecycle components must be provided as an array.");
  }

  for (const component of components) {
    if (
      component === null ||
      typeof component !== "object" ||
      typeof component.start !== "function" ||
      typeof component.stop !== "function"
    ) {
      throw new TypeError(
        "Each lifecycle component must provide start() and stop() functions.",
      );
    }
  }

  let state = "new";
  let startedComponents = [];

  async function stopComponents(targets) {
    const errors = [];

    for (const component of [...targets].reverse()) {
      try {
        await component.stop();
      } catch (error) {
        errors.push(error);
      }
    }

    return errors;
  }

  return Object.freeze({
    async start() {
      if (state !== "new") {
        throw new APError(`Cannot start lifecycle while it is ${state}.`, {
          code: "AP_LIFECYCLE_INVALID_STATE",
        });
      }

      state = "starting";

      try {
        for (const component of components) {
          await component.start();
          startedComponents.push(component);
        }
        state = "running";
      } catch (startupError) {
        const cleanupErrors = await stopComponents(startedComponents);
        startedComponents = [];
        state = "failed";

        const cause = cleanupErrors.length
          ? new AggregateError(
              [startupError, ...cleanupErrors],
              "Startup and cleanup failed.",
            )
          : startupError;

        throw new APError("Application startup failed.", {
          code: "AP_LIFECYCLE_START_FAILED",
          cause,
        });
      }
    },

    async stop() {
      if (state === "new" || state === "stopped" || state === "failed") {
        return;
      }

      if (state !== "running") {
        throw new APError(`Cannot stop lifecycle while it is ${state}.`, {
          code: "AP_LIFECYCLE_INVALID_STATE",
        });
      }

      state = "stopping";
      const errors = await stopComponents(startedComponents);
      startedComponents = [];
      state = "stopped";

      if (errors.length > 0) {
        throw new APError("Application shutdown failed.", {
          code: "AP_LIFECYCLE_STOP_FAILED",
          cause: new AggregateError(
            errors,
            "One or more lifecycle components failed to stop.",
          ),
        });
      }
    },
  });
}
