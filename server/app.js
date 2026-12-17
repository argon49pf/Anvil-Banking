const express = require("express");
const path = require("path");
const pool = require("./db");
const authenticate = require("./middleware/authenticate");

const app = express();
app.use(express.json());
app.use(require("./routes/auth"));

app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", database: "connected" });
  } catch (error) {
    console.error("Database connection failed:", error.message);
    res.status(503).json({ status: "error", database: "disconnected" });
  }
});

app.use(authenticate);
app.use(require("./routes/logout"));
app.use(express.static(path.join(__dirname, "../public")));
app.use(require("./routes/catalog"));
app.use(require("./routes/leads"));
app.use(require("./routes/users"));

module.exports = app;
