const express = require("express");
const pool = require("../db");
const { clearSessionCookie, readSessionToken, sessionTokenHash } = require("../auth");
const { logError } = require("../logger");

const router = express.Router();

router.post("/api/logout", async (req, res) => {
  const token = readSessionToken(req.headers.cookie);
  if (token) {
    try {
      await pool.query("DELETE FROM auth_sessions WHERE token_hash = $1", [sessionTokenHash(token)]);
    } catch (error) {
      logError(error, "Could not end session");
      return res.status(500).json({ error: "Could not log out. Please try again." });
    }
  }
  res.setHeader("Set-Cookie", clearSessionCookie());
  res.json({ success: true });
});

module.exports = router;
