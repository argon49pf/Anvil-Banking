const path = require("path");
const pool = require("./db");

function createApp({ requestContext, createHttpApp, createErrorHandler, createNotFoundHandler, logger }) {
  const app = createHttpApp({ requestContext, readinessCheck: () => pool.isReady() });
  app.get("/api/health", async (_req, res) => {
    const connected = await pool.isReady();
    res.status(connected ? 200 : 503).json({
      status: connected ? "ok" : "error",
      database: connected ? "connected" : "disconnected",
    });
  });

  app.use(require("express").static(path.join(__dirname, "../public")));
  app.use(require("./routes/catalog"));
  app.use(require("./routes/customers"));
  app.use(require("./routes/leads"));
  app.use(createNotFoundHandler());
  app.use(createErrorHandler({
    onError: (error) => logger.error({ err: error }, "HTTP request failed"),
  }));
  return app;
}

module.exports = createApp;
