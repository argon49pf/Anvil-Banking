const express = require("express");
const path = require("path");
const { randomBytes } = require("crypto");
const pool = require("../db");
const { logError } = require("../logger");
const { sessionCookie, sessionTokenHash, verifyPassword } = require("../auth");

const router = express.Router();

router.get("/login", (_req, res) => res.redirect("/login.html"));
router.get("/login.html", (_req, res) => res.sendFile(path.join(__dirname, "../../public/login.html")));

router.post("/api/login", async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!email || !password) return res.status(400).json({ error: "Email and password are required." });

  try {
    const { rows } = await pool.query("SELECT id, password_hash FROM users WHERE email = $1", [email]);
    const user = rows[0];
    const valid = user ? await verifyPassword(password, user.password_hash) : false;
    if (!valid) return res.status(401).json({ error: "Email or password is incorrect." });

    const token = randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000);
    await pool.query(
      "INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)",
      [sessionTokenHash(token), user.id, expiresAt]
    );
    res.setHeader("Set-Cookie", sessionCookie(token, 8 * 60 * 60));
    res.json({ success: true });
  } catch (error) {
    logError(error, "Could not log in");
    res.status(500).json({ error: "Could not log in. Please try again." });
  }
});

router.get("/api/setup-status", async (_req, res) => {
  try {
    const { rows } = await pool.query("SELECT EXISTS (SELECT 1 FROM users) AS has_users");
    res.json({ setupRequired: !rows[0].has_users });
  } catch (error) {
    logError(error, "Could not check user setup");
    res.status(500).json({ error: "Could not check user setup." });
  }
});

module.exports = router;
