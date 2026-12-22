import express from "express";

const requestIdPattern = /^[A-Za-z0-9._:-]{1,128}$/;

/**
 * Create an Express app with request IDs and live/readiness endpoints.
 * @param {{ requestContext: { run: (callback: () => void, requestId?: string) => unknown, getRequestId: () => string | undefined }, readinessCheck?: () => boolean | Promise<boolean>, jsonBodyLimitBytes?: number }} options
 */
export function createHttpApp({
  requestContext,
  readinessCheck = () => true,
  jsonBodyLimitBytes = 16 * 1024,
}) {
  if (
    !requestContext ||
    typeof requestContext.run !== "function" ||
    typeof requestContext.getRequestId !== "function"
  ) {
    throw new TypeError(
      "A request context with run() and getRequestId() is required.",
    );
  }
  if (typeof readinessCheck !== "function") {
    throw new TypeError("readinessCheck must be a function.");
  }
  if (!Number.isSafeInteger(jsonBodyLimitBytes) || jsonBodyLimitBytes < 1) {
    throw new TypeError("jsonBodyLimitBytes must be a positive safe integer.");
  }

  const app = express();
  app.use((request, response, next) => {
    const suppliedId = request.get("x-request-id");
    const requestId =
      suppliedId && requestIdPattern.test(suppliedId) ? suppliedId : undefined;

    requestContext.run(() => {
      const activeRequestId = requestContext.getRequestId();
      request.requestId = activeRequestId;
      response.set("x-request-id", activeRequestId);
      next();
    }, requestId);
  });
  app.use(express.json({ limit: jsonBodyLimitBytes }));

  app.get("/health/live", (_request, response) => {
    response.status(200).json({ status: "ok" });
  });

  app.get("/health/ready", async (_request, response) => {
    try {
      const ready = await readinessCheck();
      response.status(ready ? 200 : 503).json({
        status: ready ? "ready" : "not_ready",
      });
    } catch {
      response.status(503).json({ status: "not_ready" });
    }
  });

  return app;
}
