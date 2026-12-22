# `@anvil-platform/http-express`

Optional Express app composition, request ID, health/readiness, JSON parsing, and HTTP error helpers. It declares Node.js `>=24` and depends on Express `^5.1.0`; it has no AP package dependency.

## Local installation

The package is private and intended for local workspace or `file:` use. See the [local consumer guide](../../docs/local-consumer-guide.md).

## Public API

```js
import {
  createErrorHandler,
  createHttpApp,
  createNotFoundHandler,
} from "@anvil-platform/http-express";
import { createRequestContext } from "@anvil-platform/observability";

const requestContext = createRequestContext();
const app = createHttpApp({
  requestContext,
  jsonBodyLimitBytes: 16 * 1024,
});

app.get("/records", (_request, response) => {
  response.json({ records: [] });
});
app.use(createNotFoundHandler());
app.use(createErrorHandler());
```

`createHttpApp(options)` requires a request context with `run()` and `getRequestId()`, accepts an optional readiness callback, and accepts a positive integer `jsonBodyLimitBytes` (default `16 * 1024`). It returns an Express app with `/health/live` and `/health/ready` routes. `sendHttpError(response, request, error)` sends the standard AP JSON error shape.

Apps own their routes, middleware, server binding, authentication, and business policy. See the [HTTP API guide](../../docs/architecture/http-express-api.md).
