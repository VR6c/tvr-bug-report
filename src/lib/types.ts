/**
 * BITS — shared types & domain constants (single source of truth for
 * frontend components and backend route handlers).
 */

/* ---------------------------------- Roles --------------------------------- */

export type Role = "REPORTER" | "PRODUCT_QA" | "DEVELOPER" | "ADMIN";

export const ROLES: Role[] = ["REPORTER", "PRODUCT_QA", "DEVELOPER", "ADMIN"];

export const ROLE_LABELS: Record<Role, string> = {
  REPORTER: "Reporter",
  PRODUCT_QA: "Product / QA Lead",
  DEVELOPER: "Developer",
  ADMIN: "System Admin",
};

/* ------------------------------ Triage states ----------------------------- */

export type TriageClassification = "PENDING" | "BUG" | "BY_DESIGN" | "NEED_INFO";

export const TRIAGE_CLASSIFICATIONS: TriageClassification[] = [
  "PENDING",
  "BUG",
  "BY_DESIGN",
  "NEED_INFO",
];

export const TRIAGE_LABELS: Record<TriageClassification, string> = {
  PENDING: "Pending Triage",
  BUG: "Bug",
  BY_DESIGN: "By design",
  NEED_INFO: "Need info",
};

/* ---------------------------- Workflow statuses --------------------------- */

export type WorkflowStatus =
  | "BLOCK"
  | "FEEDBACK"
  | "IN_PROGRESS"
  | "READY_FOR_QA"
  | "DONE_DEVELOPMENT"
  | "DONE_UAT"
  | "DONE_PRODUCTION";

export const WORKFLOW_STATUSES: WorkflowStatus[] = [
  "BLOCK",
  "FEEDBACK",
  "IN_PROGRESS",
  "READY_FOR_QA",
  "DONE_DEVELOPMENT",
  "DONE_UAT",
  "DONE_PRODUCTION",
];

/** Status every new ticket starts in. */
export const INITIAL_WORKFLOW_STATUS: WorkflowStatus = "FEEDBACK";

/** Final status: the ticket becomes read-only (except for ADMIN). */
export const FINAL_WORKFLOW_STATUS: WorkflowStatus = "DONE_PRODUCTION";

export const WORKFLOW_LABELS: Record<WorkflowStatus, string> = {
  BLOCK: "Block",
  FEEDBACK: "Feedback",
  IN_PROGRESS: "In Progress",
  READY_FOR_QA: "Ready for QA",
  DONE_DEVELOPMENT: "Done Development",
  DONE_UAT: "Done UAT",
  DONE_PRODUCTION: "Done Production",
};

/** Allowed lifecycle transitions (FR-03.3 state machine). */
export const ALLOWED_STATUS_TRANSITIONS: Record<WorkflowStatus, WorkflowStatus[]> =
  Object.fromEntries(
    WORKFLOW_STATUSES.map((from) => [
      from,
      from === FINAL_WORKFLOW_STATUS ? [] : WORKFLOW_STATUSES.filter((to) => to !== from),
    ]),
  ) as Record<WorkflowStatus, WorkflowStatus[]>;

/* -------------------------------- Portals --------------------------------- */

export const PORTALS = [
  "Employee app",
  "Client portal",
  "Admin dashboard",
  "Sales portal",
  "Other",
] as const;

export type Portal = (typeof PORTALS)[number];

/* ---------------------------------- DTOs ---------------------------------- */

export interface SessionUser {
  id: number;
  fullName: string;
  email: string;
  role: Role;
}

export interface UserDTO {
  id: number;
  fullName: string;
  email: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
}

export interface FeatureDTO {
  id: number;
  name: string;
  isActive: boolean;
}

export interface BugReportDTO {
  id: number;
  featureId: number;
  feature: FeatureDTO;
  screenName: string;
  issueSummary: string;
  expectedBehavior: string;
  actualResult: string;
  triageClassification: TriageClassification;
  likelyCause: string | null;
  fixRequirement: string | null;
  clientName: string | null;
  appVersion: string | null;
  deviceOsInfo: string | null;
  attachmentUrls: string[];
  /** ISO-8601 UTC instant; render in ICT (UTC+7) */
  occurredAt: string;
  workflowStatus: WorkflowStatus;
  reporter: { id: number; fullName: string; role: Role };
  assignee: { id: number; fullName: string; role: Role } | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogDTO {
  id: number;
  bugReportId: number;
  fieldName: string;
  oldValue: string | null;
  newValue: string | null;
  changedAt: string;
  changedByUser: { id: number; fullName: string; role: Role };
}

export const COMMENT_MAX_LENGTH = 2000;

export interface CommentDTO {
  id: number;
  bugReportId: number;
  /** Top-level comment this one replies to; null for top-level comments. */
  parentId: number | null;
  body: string;
  createdAt: string;
  author: { id: number; fullName: string; role: Role };
  mentions: { id: number; fullName: string }[];
  attachmentUrls: string[];
}

export interface NotificationDTO {
  id: number;
  bugReportId: number;
  message: string;
  type: "NEED_INFO" | "READY_FOR_QA" | "ASSIGNED" | "COMMENT" | "MENTION" | "REPLY";
  isRead: boolean;
  createdAt: string;
}

export interface StatsDTO {
  total: number;
  open: number;
  pendingTriage: number;
  confirmedBugs: number;
  byDesign: number;
  needInfo: number;
  inProgress: number;
  readyForQa: number;
  doneProduction: number;
}

/**
 * Per-feature bug aggregates for the "List Bug Report by Feature" view
 * (GET /api/bugs/by-feature).
 */
export interface FeatureStatsDTO {
  id: number;
  name: string;
  isActive: boolean;
  total: number;
  /** total - doneProduction */
  open: number;
  /* by triage classification */
  pendingTriage: number;
  confirmedBugs: number;
  byDesign: number;
  needInfo: number;
  /* by workflow status */
  block: number;
  feedback: number;
  inProgress: number;
  readyForQa: number;
  doneDevelopment: number;
  doneUat: number;
  doneProduction: number;
}

export interface Paginated<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
}

/** Query params accepted by GET /api/bugs and GET /api/export */
export interface BugListQuery {
  page?: number;
  pageSize?: number;
  search?: string;
  featureId?: number;
  classification?: TriageClassification;
  status?: WorkflowStatus;
  clientName?: string;
  dateFrom?: string; // ISO
  dateTo?: string; // ISO (inclusive end of day in ICT)
  reporterId?: number;
  assigneeId?: number;
  sortBy?:
    | "id"
    | "featureId"
    | "screenName"
    | "triageClassification"
    | "workflowStatus"
    | "occurredAt"
    | "createdAt";
  sortOrder?: "asc" | "desc";
}

/** Payload for PATCH /api/bugs/:id — fields are validated per-role server-side. */
export interface BugPatchPayload {
  featureId?: number;
  screenName?: string;
  issueSummary?: string;
  expectedBehavior?: string;
  actualResult?: string;
  clientName?: string | null;
  appVersion?: string | null;
  deviceOsInfo?: string | null;
  occurredAt?: string;
  attachmentUrls?: string[];
  triageClassification?: TriageClassification;
  likelyCause?: string | null;
  fixRequirement?: string | null;
  workflowStatus?: WorkflowStatus;
  assigneeId?: number | null;
}

export interface ImportResultDTO {
  imported: number;
  /** Rows whose "No." matched an existing ticket and were updated in place. */
  updated: number;
  skipped: number;
  errors: string[];
}

/* ------------------------------ Error shape ------------------------------- */

/** All API errors use: { "error": "message" } with a proper HTTP status. */
export interface ApiError {
  error: string;
}

/* ------------------------------ Field metadata ---------------------------- */

/** Full .xlsx column order shared by export/import (FR-04.3). */
export const XLSX_COLUMNS = [
  "No.",
  "Feature",
  "Screen (Portal)",
  "Issue",
  "Expected",
  "Result",
  "Bug or by design",
  "Likely cause",
  "Fix requirement",
  "Workflow Status",
  "Client Name",
  "App Version",
  "Device / OS",
  "Occurred At (UTC+7)",
  "Reporter",
  "Assignee",
  "Created At (UTC+7)",
] as const;

/** Row shape of the sealed live notifications query (see lib/realtime.ts). */
export interface NotificationLiveRow {
  id: number;
  isRead: boolean;
}
