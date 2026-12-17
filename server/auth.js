const { createHash, randomBytes, scrypt: scryptCallback, timingSafeEqual } = require("crypto");
const { promisify } = require("util");

const scrypt = promisify(scryptCallback);

async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = await scrypt(password, salt, 64);
  return `${salt}:${derivedKey.toString("hex")}`;
}

async function verifyPassword(password, storedHash) {
  const [salt, storedKeyHex] = storedHash.split(":");
  if (!salt || !/^[a-f0-9]{128}$/i.test(storedKeyHex || "")) return false;
  const derivedKey = await scrypt(password, salt, 64);
  const storedKey = Buffer.from(storedKeyHex, "hex");
  return timingSafeEqual(derivedKey, storedKey);
}

function sessionCookie(token, maxAge) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`;
}

function clearSessionCookie() {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`;
}

function readSessionToken(cookieHeader = "") {
  const sessionCookieValue = cookieHeader.split(";").map((part) => part.trim())
    .find((part) => part.startsWith("session="));
  return sessionCookieValue?.slice("session=".length) || "";
}

function sessionTokenHash(token) {
  return createHash("sha256").update(token).digest("hex");
}

module.exports = {
  clearSessionCookie,
  hashPassword,
  readSessionToken,
  sessionCookie,
  sessionTokenHash,
  verifyPassword,
};
