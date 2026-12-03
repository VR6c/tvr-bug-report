import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FIELD_LABELS,
  canDeleteComment,
  commentRecipients,
  fieldsAllowedForRole,
  isTransitionAllowed,
  resolveRequestedStatus,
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

test("only the author or an admin may delete a comment", () => {
  assert.ok(canDeleteComment({ id: 5, role: "REPORTER" }, { authorId: 5 }));
  assert.ok(!canDeleteComment({ id: 6, role: "PRODUCT_QA" }, { authorId: 5 }));
  assert.ok(canDeleteComment({ id: 6, role: "ADMIN" }, { authorId: 5 }));
});
