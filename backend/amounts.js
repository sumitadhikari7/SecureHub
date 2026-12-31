"use strict";

function parseMoney(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value).trim();
  return /^(?:\d{1,10}(?:\.\d{0,2})?|\.\d{1,2})$/.test(text) ? Number(text) : null;
}

module.exports = { parseMoney };
