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
  if (triage === "BY_DESIGN") return "CLOSED";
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

/** Authors may delete their own comments; ADMIN may delete any. */
export function canDeleteComment(
  user: { id: number; role: Role },
  comment: { authorId: number },
): boolean {
  return user.role === "ADMIN" || comment.authorId === user.id;
}
