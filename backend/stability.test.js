"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { parseMoney } = require("./amounts");
const { hashPassword, verifyPassword } = require("./passwords");

test("money accepts exact cents and rejects values PostgreSQL would round", () => {
  assert.equal(parseMoney("100.01"), 100.01);
  assert.equal(parseMoney(123), 123);
  for (const invalid of ["123.001", "Infinity", "NaN", "1e9", "", [], true, "10000000000"]) {
    assert.equal(parseMoney(invalid), null);
  }
});

test("new passwords use random salts and legacy passwords can be upgraded", async () => {
  const password = "local fixture password";
  const first = await hashPassword(password);
  assert.notEqual(first, await hashPassword(password));
  assert.deepEqual(await verifyPassword(password, first), { upgrade: null });
  assert.equal(await verifyPassword("wrong password", first), null);
  const result = await verifyPassword(password, password);
  assert.deepEqual(await verifyPassword(password, result.upgrade), { upgrade: null });
});
