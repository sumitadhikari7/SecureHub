"use strict";

const { randomBytes, scrypt, timingSafeEqual } = require("node:crypto");
const { promisify } = require("node:util");

const derive = promisify(scrypt);
const params = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const encoded = /^scrypt-v1\$([a-f0-9]{32})\$([a-f0-9]{64})$/;

function validPassword(password) {
  return typeof password === "string" && password.length > 0 && password.length <= 1024;
}

async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await derive(password, salt, 32, params);
  return `scrypt-v1\$${salt.toString("hex")}\$${key.toString("hex")}`;
}

async function verifyPassword(password, stored, { trimLegacy = false } = {}) {
  if (!validPassword(password) || typeof stored !== "string" || !stored) return null;
  const match = encoded.exec(stored);

  if (match) {
    const key = await derive(password, Buffer.from(match[1], "hex"), 32, params);
    return timingSafeEqual(key, Buffer.from(match[2], "hex")) ? { upgrade: null } : null;
  }

  const candidate = trimLegacy ? password.trim() : password;
  const legacy = trimLegacy ? stored.trim() : stored;
  const a = Buffer.from(candidate);
  const b = Buffer.from(legacy);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return { upgrade: await hashPassword(password) };
}

module.exports = { hashPassword, verifyPassword, validPassword };
