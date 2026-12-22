const express = require("express");
const { randomBytes } = require("crypto");
const pool = require("../db");
const { hashPassword, sessionCookie, sessionTokenHash } = require("../auth");
const { logError } = require("../logger");

const router = express.Router();

router.get("/api/users", async (_req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, first_name AS "First Name", last_name AS "Last Name",
              email AS "Email", created_at AS "Created At"
       FROM users ORDER BY created_at DESC, id DESC`
    );
    res.json(rows);
  } catch (error) {
    logError(error, "Could not load users");
    res.status(500).json({ error: "Could not load users." });
  }
});

router.post("/api/users", async (req, res) => {
  const firstName = typeof req.body?.firstName === "string" ? req.body.firstName.trim() : "";
  const lastName = typeof req.body?.lastName === "string" ? req.body.lastName.trim() : "";
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!firstName || !lastName || !email || !password) {
    return res.status(400).json({ error: "First Name, Last Name, Email, and Password are required." });
  }
  if (firstName.length > 200 || lastName.length > 200 || email.length > 320) {
    return res.status(400).json({ error: "Name or email is too long." });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: "Enter a valid email address." });
  }
  if (password.length < 8 || Buffer.byteLength(password, "utf8") > 1024) {
    return res.status(400).json({ error: "Password must be at least 8 characters." });
  }

  try {
    const passwordHash = await hashPassword(password);
    const { rows } = await pool.query(
      `INSERT INTO users (first_name, last_name, email, password_hash)
       VALUES ($1, $2, $3, $4)
       RETURNING id, first_name AS "First Name", last_name AS "Last Name",
                 email AS "Email", created_at AS "Created At"`,
      [firstName, lastName, email, passwordHash]
    );
    if (!req.user) {
      const token = randomBytes(32).toString("hex");
      const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000);
      await pool.query(
        "INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)",
        [sessionTokenHash(token), rows[0].id, expiresAt]
      );
      res.setHeader("Set-Cookie", sessionCookie(token, 8 * 60 * 60));
    }
    res.status(201).json(rows[0]);
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "A user with that email already exists." });
    logError(error, "Could not create user");
    res.status(500).json({ error: "Could not create user." });
  }
});

module.exports = router;
