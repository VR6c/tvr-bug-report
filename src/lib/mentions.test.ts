import assert from "node:assert/strict";
import test from "node:test";
import {
  findMentionQuery,
  insertMention,
  pruneMentions,
  splitMentions,
  suggestMentions,
} from "./mentions.ts";

test("findMentionQuery triggers at start or after whitespace only", () => {
  assert.deepEqual(findMentionQuery("@As", 3), { start: 0, query: "As" });
  assert.deepEqual(findMentionQuery("hi @Ouk A", 9), { start: 3, query: "Ouk A" });
  assert.deepEqual(findMentionQuery("hi @", 4), { start: 3, query: "" });
  assert.equal(findMentionQuery("mail me a@b", 11), null);
  assert.equal(findMentionQuery("no at sign", 5), null);
  assert.equal(findMentionQuery("@Ann\nnext line", 14), null);
  assert.equal(findMentionQuery(`@${"x".repeat(41)}`, 42), null);
});

test("findMentionQuery only looks left of the caret", () => {
  assert.deepEqual(findMentionQuery("hi @Ann and more", 7), { start: 3, query: "Ann" });
});

test("suggestMentions ranks prefix matches first and honours exclude and the limit", () => {
  const users = [
    { id: 1, fullName: "Hok Ratha" },
    { id: 2, fullName: "Ouk Asda" },
    { id: 3, fullName: "Asda Lee" },
    { id: 4, fullName: "Theara" },
  ];
  assert.deepEqual(suggestMentions(users, "asda").map((u) => u.id), [3, 2]);
  assert.deepEqual(suggestMentions(users, "asda", [3]).map((u) => u.id), [2]);
  assert.deepEqual(suggestMentions(users, "").length, 4);
  assert.deepEqual(suggestMentions(users, "zzz"), []);
  const many = Array.from({ length: 20 }, (_, i) => ({ id: i, fullName: `User ${i}` }));
  assert.equal(suggestMentions(many, "user").length, 6);
});

test("insertMention replaces @query and moves the caret past the trailing space", () => {
  assert.deepEqual(insertMention("hi @As there", 3, 6, "Ouk Asda", 100), {
    text: "hi @Ouk Asda  there",
    caret: 13,
  });
  assert.equal(insertMention("@A", 0, 2, "Ouk Asda", 5), null);
});

test("pruneMentions drops users whose @Full Name was deleted and dedupes", () => {
  const picked = [
    { id: 1, fullName: "Ouk Asda" },
    { id: 2, fullName: "Theara" },
    { id: 1, fullName: "Ouk Asda" },
  ];
  assert.deepEqual(pruneMentions("hey @Ouk Asda", picked), [{ id: 1, fullName: "Ouk Asda" }]);
  assert.deepEqual(pruneMentions("hey Ouk Asda", picked), []);
});

test("splitMentions highlights only stored whole @Full Name tokens", () => {
  const mentions = [{ id: 1, fullName: "Ouk Asda" }];
  assert.deepEqual(splitMentions("hi @Ouk Asda, ok? @Ouk Asda", mentions), [
    { text: "hi ", mention: false },
    { text: "@Ouk Asda", mention: true },
    { text: ", ok? ", mention: false },
    { text: "@Ouk Asda", mention: true },
  ]);
  assert.deepEqual(splitMentions("@Ouk Asdas and @Theara", mentions), [
    { text: "@Ouk Asdas and @Theara", mention: false },
  ]);
  assert.deepEqual(splitMentions("plain <b>x</b>", []), [{ text: "plain <b>x</b>", mention: false }]);
  assert.deepEqual(splitMentions("", mentions), []);
});

test("splitMentions prefers the longer name when names overlap", () => {
  const mentions = [
    { id: 1, fullName: "Ann" },
    { id: 2, fullName: "Ann Lee" },
  ];
  assert.deepEqual(splitMentions("@Ann Lee", mentions), [{ text: "@Ann Lee", mention: true }]);
});
