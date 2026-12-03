import { test } from "node:test";
import assert from "node:assert/strict";
import {
  attachmentUrlsSchema,
  extensionOf,
  isAllowedUploadExtension,
  isInlineExtension,
  isSafeAttachmentUrl,
} from "./attachments.ts";

const GOOD = "/api/files/123e4567-e89b-12d3-a456-426614174000.png";

test("accepts only URLs produced by the upload route", () => {
  assert.ok(isSafeAttachmentUrl(GOOD));
  for (const bad of [
    "javascript:alert(1)",
    "https://evil.example/x.png",
    "//evil.example/x.png",
    "/api/files/../../etc/passwd",
    "/api/files/not-a-uuid.png",
    `${GOOD}?x=1`,
    ` ${GOOD}`,
    "",
  ]) {
    assert.equal(isSafeAttachmentUrl(bad), false, bad);
  }
});

test("schema rejects bad entries and oversized lists", () => {
  assert.ok(attachmentUrlsSchema.safeParse([GOOD]).success);
  assert.equal(attachmentUrlsSchema.safeParse([GOOD, "javascript:1"]).success, false);
  assert.equal(attachmentUrlsSchema.safeParse(Array(21).fill(GOOD)).success, false);
});

test("upload allowlist blocks script-capable types", () => {
  for (const name of ["a.html", "a.htm", "a.svg", "a.js", "a.xml", "a", "a.PNG.html"]) {
    assert.equal(isAllowedUploadExtension(extensionOf(name)), false, name);
  }
  for (const name of ["a.png", "A.JPG", "r.pdf", "x.log"]) {
    assert.ok(isAllowedUploadExtension(extensionOf(name)), name);
  }
});

test("allowlist lookup ignores prototype keys", () => {
  assert.equal(isAllowedUploadExtension("constructor"), false);
  assert.equal(isAllowedUploadExtension("__proto__"), false);
});

test("only raster images and videos render inline", () => {
  assert.ok(isInlineExtension(".png"));
  assert.ok(isInlineExtension(".mp4"));
  assert.equal(isInlineExtension(".pdf"), false);
  assert.equal(isInlineExtension(".txt"), false);
});
