import { test } from "node:test";
import assert from "node:assert/strict";
import { passwordSchema } from "./password-policy.ts";

test("accepts a normal passphrase", () => {
  assert.ok(passwordSchema.safeParse("correct horse battery").success);
});

test("rejects short passwords", () => {
  assert.equal(passwordSchema.safeParse("short1").success, false);
});

test("rejects repeated-character and blank passwords", () => {
  assert.equal(passwordSchema.safeParse("aaaaaaaaaaaa").success, false);
  assert.equal(passwordSchema.safeParse("            ").success, false);
});

test("rejects more than 72 bytes (bcrypt truncation)", () => {
  assert.equal(passwordSchema.safeParse("a1".repeat(36)).success, true);
  assert.equal(passwordSchema.safeParse("a1".repeat(37)).success, false);
  // 30 emoji = 120 bytes though only 30 characters
  assert.equal(passwordSchema.safeParse("😀".repeat(30)).success, false);
});
