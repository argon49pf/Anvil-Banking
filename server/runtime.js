const { randomUUID } = require("node:crypto");
const { AsyncLocalStorage } = require("node:async_hooks");
const express = require("express");
const pino = require("pino");
const { Pool } = require("pg");

function createRuntime() {
  const storage = new AsyncLocalStorage();
  const requestContext = {
    getRequestId: () => storage.getStore()?.requestId,
    run(callback, requestId = randomUUID()) {
      return storage.run({ requestId }, callback);
    },
  };

  function createLogger({ name, level = "info" }) {
    return pino({ name, level, mixin: () => {
      const requestId = requestContext.getRequestId();
      return requestId === undefined ? {} : { requestId };
    } });
  }

  function createPostgresDatabase({ connectionString, max = 10, connectionTimeoutMillis = 1000,
    queryTimeoutMillis = 1500, onPoolError = () => {} }) {
    const pool = new Pool({ connectionString, max, connectionTimeoutMillis, query_timeout: queryTimeoutMillis });
    let started = false;
    let stopped = false;
    pool.on("error", onPoolError);
    return Object.freeze({
      async start() {
        if (stopped) throw new Error("Cannot start a stopped database pool.");
        await pool.query("SELECT 1");
        started = true;
      },
      async stop() { if (!stopped) { stopped = true; started = false; await pool.end(); } },
      async isReady() {
        if (!started || stopped) return false;
        try { await pool.query("SELECT 1"); return true; } catch { return false; }
      },
      query(text, values) {
        if (!started || stopped) throw new Error("Database pool is not running.");
        return pool.query(text, values);
      },
      async transaction(callback) {
        if (!started || stopped) throw new Error("Database pool is not running.");
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const result = await callback(client);
          await client.query("COMMIT");
          return result;
        } catch (error) {
          try { await client.query("ROLLBACK"); } catch (rollbackError) {
            const failure = new Error("Transaction failed and rollback also failed.", { cause: error });
            failure.rollbackError = rollbackError;
            throw failure;
          }
          throw error;
        } finally { client.release(); }
      },
    });
  }

  function createLifecycle(components) {
    let state = "new";
    let started = [];
    async function stopComponents(targets) {
      const errors = [];
      for (const component of [...targets].reverse()) {
        try { await component.stop(); } catch (error) { errors.push(error); }
      }
      return errors;
    }
    return {
      async start() {
        if (state !== "new") throw new Error(`Cannot start lifecycle while it is ${state}.`);
        state = "starting";
        try {
          for (const component of components) { await component.start(); started.push(component); }
          state = "running";
        } catch (error) {
          await stopComponents(started); started = []; state = "failed";
          throw new Error("Application startup failed.", { cause: error });
        }
      },
      async stop() {
        if (["new", "stopped", "failed"].includes(state)) return;
        if (state !== "running") throw new Error(`Cannot stop lifecycle while it is ${state}.`);
        state = "stopping";
        const errors = await stopComponents(started); started = []; state = "stopped";
        if (errors.length) throw new AggregateError(errors, "Application shutdown failed.");
      },
    };
  }

  function createHttpApp({ requestContext, readinessCheck = () => true, jsonBodyLimitBytes = 16 * 1024 }) {
    const app = express();
    app.use((request, response, next) => {
      const suppliedId = request.get("x-request-id");
      const id = suppliedId && /^[A-Za-z0-9._:-]{1,128}$/.test(suppliedId) ? suppliedId : undefined;
      requestContext.run(() => {
        request.requestId = requestContext.getRequestId();
        response.set("x-request-id", request.requestId);
        next();
      }, id);
    });
    app.use(express.json({ limit: jsonBodyLimitBytes }));
    app.get("/health/live", (_request, response) => response.status(200).json({ status: "ok" }));
    app.get("/health/ready", async (_request, response) => {
      try {
        const ready = await readinessCheck();
        response.status(ready ? 200 : 503).json({ status: ready ? "ready" : "not_ready" });
      } catch { response.status(503).json({ status: "not_ready" }); }
    });
    return app;
  }

  function sendError(response, request, error) {
    return response.status(error.status).json({ error: { code: error.code, message: error.message, requestId: request.requestId } });
  }
  function createNotFoundHandler() {
    return (request, response) => sendError(response, request, { status: 404, code: "HTTP_NOT_FOUND", message: "Route not found." });
  }
  function createErrorHandler({ onError = () => {} } = {}) {
    return (error, request, response, next) => {
      if (response.headersSent) return next(error);
      onError(error);
      const status = Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599 ? error.status : 500;
      const code = status === 413 ? "HTTP_PAYLOAD_TOO_LARGE" : status < 500 ? "HTTP_BAD_REQUEST" : "HTTP_INTERNAL_ERROR";
      const message = status === 413 ? "Request body is too large." : status === 400 ? "Request body is invalid." : "An internal error occurred.";
      sendError(response, request, { status, code, message });
    };
  }

  return { requestContext, createLogger, createPostgresDatabase, createLifecycle,
    createHttpApp, createErrorHandler, createNotFoundHandler };
}

module.exports = { createRuntime };
