import { test } from "node:test";
import assert from "node:assert/strict";
import { checkRateLimit, resetRateLimit } from "./rate-limit.ts";

test("blocks after the limit and reports a retry delay", () => {
  const key = "t:block";
  for (let i = 0; i < 3; i++) assert.ok(checkRateLimit(key, 3, 60_000).allowed);
  const blocked = checkRateLimit(key, 3, 60_000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds > 0);
});

test("reset clears the bucket", () => {
  const key = "t:reset";
  for (let i = 0; i < 5; i++) checkRateLimit(key, 2, 60_000);
  resetRateLimit(key);
  assert.ok(checkRateLimit(key, 2, 60_000).allowed);
});

test("keys are independent", () => {
  for (let i = 0; i < 5; i++) checkRateLimit("t:a", 1, 60_000);
  assert.ok(checkRateLimit("t:b", 1, 60_000).allowed);
});
