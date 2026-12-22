# `@anvil-platform/observability`

Pino logger setup and asynchronous request ID context for Node.js apps. It declares Node.js `>=24` and depends on Pino `^10.3.1`.

## Local installation

The package is private and intended for local workspace or `file:` use. See the [local consumer guide](../../docs/local-consumer-guide.md).

## Public API

```js
import {
  createLogger,
  createRequestContext,
} from "@anvil-platform/observability";

const requestContext = createRequestContext();
const logger = createLogger({ name: "my-app", requestContext });

await requestContext.run(async () => {
  logger.info("Request handled");
});
```

`createRequestContext()` returns `run(callback, requestId?)` and `getRequestId()`. `createLogger({ name, level?, requestContext? })` returns a Pino logger with the active request ID included in log records; `name` must be non-blank and `level` defaults to `info`.

Apps own log destinations, redaction, and operational monitoring; avoid logging secrets. See the [observability API guide](../../docs/architecture/observability-api.md).
