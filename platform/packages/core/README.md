# `@anvil-platform/core`

Framework-independent primitives for app configuration, shared errors, and lifecycle coordination. This package has no runtime dependencies and declares Node.js `>=24`.

## Local installation

The package is private and intended for local workspace or `file:` use. See the [local consumer guide](../../docs/local-consumer-guide.md).

## Public API

```js
import {
  APError,
  createLifecycle,
  requireConfigString,
} from "@anvil-platform/core";

const appName = requireConfigString("APP_NAME", process.env.APP_NAME);
const lifecycle = createLifecycle([
  {
    async start() {
      // Start an app-owned component here.
    },
    async stop() {
      // Stop the same component here.
    },
  },
]);
```

- `requireConfigString(name, value)` returns a non-blank string or throws `APError` with code `AP_CONFIG_INVALID`; it does not load configuration.
- `APError(message, { code, cause })` is the shared AP error type.
- `createLifecycle(components)` starts components in order and stops them in reverse order; it is a one-shot coordinator.

Apps own configuration sources, application composition, and lifecycle components. See the [configuration](../../docs/architecture/configuration-api.md), [error](../../docs/architecture/error-api.md), and [lifecycle](../../docs/architecture/lifecycle-api.md) API guides.
