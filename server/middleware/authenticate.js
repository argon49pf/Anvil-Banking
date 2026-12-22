const pool = require("../db");
const { clearSessionCookie, readSessionToken, sessionTokenHash } = require("../auth");
const { logError } = require("../logger");

async function authenticate(req, res, next) {
  if (req.path === "/login" || req.path === "/login.html" || req.path === "/anvil-mark.png" || req.path === "/api/login" || req.path === "/api/setup-status" || req.path === "/api/health") {
    return next();
  }

  const token = readSessionToken(req.headers.cookie);
  if (!token) {
    if (req.path === "/users.html" || req.path === "/api/users") {
      try {
        const { rows } = await pool.query("SELECT EXISTS (SELECT 1 FROM users) AS has_users");
        if (!rows[0].has_users) return next();
      } catch (error) {
        logError(error, "Could not check initial user setup");
        return res.status(503).send("Unable to check user setup. Please try again shortly.");
      }
    }
    if (req.path.startsWith("/api/")) return res.status(401).json({ error: "Please log in." });
    return res.redirect("/login.html");
  }

  try {
    const { rows } = await pool.query(
      `SELECT u.id, u.email FROM auth_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > NOW()`,
      [sessionTokenHash(token)]
    );
    if (!rows.length) {
      res.setHeader("Set-Cookie", clearSessionCookie());
      if (req.path.startsWith("/api/")) return res.status(401).json({ error: "Your session expired. Please log in again." });
      return res.redirect("/login.html");
    }
    req.user = rows[0];
    next();
  } catch (error) {
    logError(error, "Could not verify session");
    res.status(503).send("Unable to verify your session. Please try again shortly.");
  }
}

module.exports = authenticate;
