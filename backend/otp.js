"use strict";

const { randomInt } = require("node:crypto");
const TTL_SECONDS = 300;
const COOLDOWN_SECONDS = 30;

// The Redis script consumes a correct OTP once and caps guesses per challenge.
const CONSUME = `
local code = redis.call('GET', KEYS[1])
if not code then return 0 end
if code == ARGV[1] then
  redis.call('DEL', KEYS[1], KEYS[2])
  return 1
end
local attempts = redis.call('INCR', KEYS[2])
if attempts == 1 then redis.call('EXPIRE', KEYS[2], ${TTL_SECONDS}) end
if attempts >= 5 then redis.call('DEL', KEYS[1], KEYS[2]) end
return 0
`;

async function issueOtp(redis, key) {
  const allowed = await redis.set(`${key}:cooldown`, "1", { NX: true, EX: COOLDOWN_SECONDS });
  if (!allowed) return null;
  const code = String(randomInt(100000, 1000000));
  await redis.multi().del(`${key}:attempts`).setEx(key, TTL_SECONDS, code).exec();
  return code;
}

async function consumeOtp(redis, key, code) {
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) return false;
  return (await redis.eval(CONSUME, { keys: [key, `${key}:attempts`], arguments: [code] })) === 1;
}

module.exports = { issueOtp, consumeOtp };
