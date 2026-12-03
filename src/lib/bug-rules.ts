/**
 * BITS — pure RBAC and workflow rules for bug tickets, kept free of I/O so
 * they can be unit-tested (see bug-rules.test.ts).
 */
import {
  ALLOWED_STATUS_TRANSITIONS,
  type Role,
  type TriageClassification,
  type WorkflowStatus,
} from "./types.ts";

/** Humanized labels used for permission errors and audit trail rows. */
export const FIELD_LABELS: Record<string, string> = {
  featureId: "Feature",
  screenName: "Screen (Portal)",
  issueSummary: "Issue",
  expectedBehavior: "Expected",
  actualResult: "Result",
  triageClassification: "Triage classification",
  likelyCause: "Likely cause",
  fixRequirement: "Fix requirement",
  clientName: "Client Name",
  appVersion: "App Version",
  deviceOsInfo: "Device / OS",
  occurredAt: "Occurred At",
  attachmentUrls: "Attachments",
  workflowStatus: "Workflow status",
  assigneeId: "Assignee",
};

export const REPORTER_FIELDS = [
  "featureId",
  "screenName",
  "issueSummary",
  "expectedBehavior",
  "actualResult",
  "clientName",
  "appVersion",
  "deviceOsInfo",
  "occurredAt",
  "attachmentUrls",
] as const;

const QA_FIELDS = ["triageClassification", "fixRequirement", "workflowStatus", "assigneeId"] as const;

const DEVELOPER_FIELDS = ["likelyCause", "workflowStatus"] as const;

export function fieldsAllowedForRole(role: Role): Set<string> {
  switch (role) {
    case "ADMIN":
      return new Set(Object.keys(FIELD_LABELS));
    case "REPORTER":
      return new Set(REPORTER_FIELDS);
    case "PRODUCT_QA":
      return new Set([...REPORTER_FIELDS, ...QA_FIELDS]);
    case "DEVELOPER":
      return new Set(DEVELOPER_FIELDS);
    default:
      return new Set();
  }
}

/** The status a PATCH asks for. "By design" always closes the ticket. */
export function resolveRequestedStatus(
  triage: TriageClassification | undefined,
  workflowStatus: WorkflowStatus | undefined,
): WorkflowStatus | undefined {
  if (triage === "BY_DESIGN") return "DONE_PRODUCTION";
  return workflowStatus;
}

/** Whether moving `current` -> `next` is legal; "by design" bypasses the map. */
export function isTransitionAllowed(
  current: WorkflowStatus,
  next: WorkflowStatus,
  triage: TriageClassification | undefined,
): boolean {
  if (next === current) return true;
  if (triage === "BY_DESIGN") return true;
  return ALLOWED_STATUS_TRANSITIONS[current].includes(next);
}

/** Reporter and assignee are told about a new comment, except the author, without duplicates. */
export function commentRecipients(
  bug: { reporterId: number; assigneeId: number | null },
  authorId: number,
): number[] {
  const ids = new Set<number>([bug.reporterId]);
  if (bug.assigneeId !== null) ids.add(bug.assigneeId);
  ids.delete(authorId);
  return [...ids];
}

export const MAX_MENTIONS = 10;

/** True when `@fullName` appears in the body as a whole mention (not inside an email or a longer name). */
export function bodyMentions(body: string, fullName: string): boolean {
  const token = `@${fullName}`;
  const word = /[\p{L}\p{N}_]/u;
  for (let i = body.indexOf(token); i !== -1; i = body.indexOf(token, i + 1)) {
    const before = i === 0 ? "" : body[i - 1];
    const after = body[i + token.length] ?? "";
    if (!word.test(before) && !word.test(after)) return true;
  }
  return false;
}

/**
 * Keeps only the requested ids that are real candidates, are not the author and
 * are still written in the body; deduped and capped at MAX_MENTIONS.
 */
export function validMentionIds(
  body: string,
  requestedIds: number[],
  candidates: { id: number; fullName: string }[],
  authorId: number,
): number[] {
  const byId = new Map(candidates.map((c) => [c.id, c.fullName]));
  const ids = new Set<number>();
  for (const id of requestedIds) {
    const name = byId.get(id);
    if (name === undefined || id === authorId) continue;
    if (bodyMentions(body, name)) ids.add(id);
    if (ids.size === MAX_MENTIONS) break;
  }
  return [...ids];
}

/**
 * Who gets which notification for a new comment. Mentioned users get MENTION only,
 * so a reporter/assignee who is also mentioned is not notified twice. The author of the
 * comment being replied to gets REPLY only, which wins over COMMENT and MENTION.
 */
export function commentNotificationTargets(
  bug: { reporterId: number; assigneeId: number | null },
  authorId: number,
  mentionedIds: number[],
  replyToAuthorId: number | null = null,
): { comment: number[]; mention: number[]; reply: number[] } {
  const reply = replyToAuthorId !== null && replyToAuthorId !== authorId ? [replyToAuthorId] : [];
  const replied = new Set(reply);
  const mention = [...new Set(mentionedIds.filter((id) => id !== authorId))].filter(
    (id) => !replied.has(id),
  );
  const mentioned = new Set(mention);
  const comment = commentRecipients(bug, authorId).filter(
    (id) => !mentioned.has(id) && !replied.has(id),
  );
  return { comment, mention, reply };
}

/** Authors may delete their own comments; ADMIN may delete any. */
export function canDeleteComment(
  user: { id: number; role: Role },
  comment: { authorId: number },
): boolean {
  return user.role === "ADMIN" || comment.authorId === user.id;
}
