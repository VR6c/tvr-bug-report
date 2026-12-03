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
  | "NEW"
  | "TRIAGED"
  | "IN_PROGRESS"
  | "READY_FOR_QA"
  | "CLOSED";

export const WORKFLOW_STATUSES: WorkflowStatus[] = [
  "NEW",
  "TRIAGED",
  "IN_PROGRESS",
  "READY_FOR_QA",
  "CLOSED",
];

export const WORKFLOW_LABELS: Record<WorkflowStatus, string> = {
  NEW: "New",
  TRIAGED: "Triaged",
  IN_PROGRESS: "In Progress",
  READY_FOR_QA: "Ready for QA",
  CLOSED: "Closed",
};

/** Allowed lifecycle transitions (FR-03.3 state machine). */
export const ALLOWED_STATUS_TRANSITIONS: Record<WorkflowStatus, WorkflowStatus[]> = {
  NEW: ["TRIAGED", "IN_PROGRESS"],
  TRIAGED: ["IN_PROGRESS", "CLOSED"],
  IN_PROGRESS: ["READY_FOR_QA"],
  READY_FOR_QA: ["CLOSED", "IN_PROGRESS"], // QA can reject back to dev
  CLOSED: [],
};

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
  type: "NEED_INFO" | "READY_FOR_QA" | "ASSIGNED" | "COMMENT" | "MENTION";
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
  closed: number;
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
  /** total - closed */
  open: number;
  /* by triage classification */
  pendingTriage: number;
  confirmedBugs: number;
  byDesign: number;
  needInfo: number;
  /* by workflow status */
  newCount: number;
  triaged: number;
  inProgress: number;
  readyForQa: number;
  closed: number;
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

/** Which columns belong to the blue "Reporter Submission" header group (FR-04.1). */
export const REPORTER_GROUP_FIELDS = [
  "No.",
  "Feature",
  "Screen (Portal)",
  "Issue",
  "Expected",
  "Result",
] as const;

/** Which columns belong to the green "Triage & Engineering" header group (FR-04.1). */
export const TRIAGE_GROUP_FIELDS = [
  "Bug or by design",
  "Likely cause",
  "Fix requirement",
] as const;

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
