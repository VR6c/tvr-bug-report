import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FIELD_LABELS,
  MAX_MENTIONS,
  bodyMentions,
  canDeleteComment,
  commentNotificationTargets,
  commentRecipients,
  fieldsAllowedForRole,
  isTransitionAllowed,
  resolveRequestedStatus,
  validMentionIds,
} from "./bug-rules.ts";
import { ROLES, WORKFLOW_STATUSES, type WorkflowStatus } from "./types.ts";

test("only ADMIN may edit every field", () => {
  const all = Object.keys(FIELD_LABELS);
  assert.deepEqual([...fieldsAllowedForRole("ADMIN")].sort(), all.sort());
  for (const role of ROLES.filter((r) => r !== "ADMIN")) {
    assert.ok(fieldsAllowedForRole(role).size < all.length, role);
  }
});

test("reporters cannot triage, assign, or change status", () => {
  const f = fieldsAllowedForRole("REPORTER");
  for (const field of ["triageClassification", "workflowStatus", "assigneeId", "likelyCause", "fixRequirement"]) {
    assert.equal(f.has(field), false, field);
  }
  assert.ok(f.has("issueSummary"));
});

test("developers only edit likely cause and status", () => {
  assert.deepEqual([...fieldsAllowedForRole("DEVELOPER")].sort(), ["likelyCause", "workflowStatus"]);
});

test("QA can edit reporter-submitted content but not likely cause", () => {
  const f = fieldsAllowedForRole("PRODUCT_QA");
  for (const field of ["issueSummary", "attachmentUrls"]) {
    assert.equal(f.has(field), true, field);
  }
  assert.equal(f.has("likelyCause"), false);
  assert.ok(f.has("assigneeId") && f.has("fixRequirement"));
});

test("unknown roles get no fields", () => {
  assert.equal(fieldsAllowedForRole("HACKER" as never).size, 0);
});

test("status transitions follow the workflow map", () => {
  const legal: Array<[WorkflowStatus, WorkflowStatus]> = [
    ["NEW", "TRIAGED"],
    ["NEW", "IN_PROGRESS"],
    ["TRIAGED", "IN_PROGRESS"],
    ["TRIAGED", "CLOSED"],
    ["IN_PROGRESS", "READY_FOR_QA"],
    ["READY_FOR_QA", "CLOSED"],
    ["READY_FOR_QA", "IN_PROGRESS"],
  ];
  for (const [from, to] of legal) assert.ok(isTransitionAllowed(from, to, undefined), `${from}->${to}`);

  for (const from of WORKFLOW_STATUSES) {
    for (const to of WORKFLOW_STATUSES) {
      if (from === to || legal.some(([a, b]) => a === from && b === to)) continue;
      assert.equal(isTransitionAllowed(from, to, undefined), false, `${from}->${to}`);
    }
  }
});

test("closed tickets cannot reopen, except through by-design", () => {
  assert.equal(isTransitionAllowed("CLOSED", "IN_PROGRESS", undefined), false);
  assert.equal(isTransitionAllowed("IN_PROGRESS", "CLOSED", "BY_DESIGN"), true);
});

test("by-design always resolves to CLOSED, overriding the requested status", () => {
  assert.equal(resolveRequestedStatus("BY_DESIGN", "IN_PROGRESS"), "CLOSED");
  assert.equal(resolveRequestedStatus("BUG", "TRIAGED"), "TRIAGED");
  assert.equal(resolveRequestedStatus("BUG", undefined), undefined);
});

test("comment recipients are deduped and exclude the author", () => {
  assert.deepEqual(commentRecipients({ reporterId: 1, assigneeId: 2 }, 3), [1, 2]);
  assert.deepEqual(commentRecipients({ reporterId: 1, assigneeId: 1 }, 3), [1]);
  assert.deepEqual(commentRecipients({ reporterId: 1, assigneeId: null }, 3), [1]);
  assert.deepEqual(commentRecipients({ reporterId: 1, assigneeId: 2 }, 1), [2]);
  assert.deepEqual(commentRecipients({ reporterId: 1, assigneeId: null }, 1), []);
});

test("bodyMentions matches whole @Full Name only", () => {
  assert.ok(bodyMentions("hi @Ann Lee, please look", "Ann Lee"));
  assert.ok(bodyMentions("@Ann Lee", "Ann Lee"));
  assert.ok(!bodyMentions("hi @Ann Leeds", "Ann Lee"));
  assert.ok(!bodyMentions("mail x@Ann Lee", "Ann Lee"));
  assert.ok(!bodyMentions("hi Ann Lee", "Ann Lee"));
});

test("validMentionIds drops unknown, author, stale and duplicate ids and caps the list", () => {
  const users = [
    { id: 1, fullName: "Ann Lee" },
    { id: 2, fullName: "Bob" },
    { id: 3, fullName: "Cy" },
  ];
  assert.deepEqual(validMentionIds("@Ann Lee @Bob", [1, 2, 1], users, 9), [1, 2]);
  assert.deepEqual(validMentionIds("@Ann Lee @Bob", [1, 2], users, 2), [1]);
  assert.deepEqual(validMentionIds("@Ann Lee", [1, 2, 99], users, 9), [1]);
  const many = Array.from({ length: 15 }, (_, i) => ({ id: i + 1, fullName: `U${i + 1}x` }));
  const body = many.map((u) => `@${u.fullName}`).join(" ");
  assert.equal(validMentionIds(body, many.map((u) => u.id), many, 99).length, MAX_MENTIONS);
});

test("mentioned users get MENTION only; author is never notified", () => {
  const bug = { reporterId: 1, assigneeId: 2 };
  assert.deepEqual(commentNotificationTargets(bug, 3, []), { comment: [1, 2], mention: [] });
  assert.deepEqual(commentNotificationTargets(bug, 3, [1, 4]), { comment: [2], mention: [1, 4] });
  assert.deepEqual(commentNotificationTargets(bug, 1, [1, 4]), { comment: [2], mention: [4] });
});

test("only the author or an admin may delete a comment", () => {
  assert.ok(canDeleteComment({ id: 5, role: "REPORTER" }, { authorId: 5 }));
  assert.ok(!canDeleteComment({ id: 6, role: "PRODUCT_QA" }, { authorId: 5 }));
  assert.ok(canDeleteComment({ id: 6, role: "ADMIN" }, { authorId: 5 }));
});
