/**
 * BITS — client-side RBAC helpers (mirrors server-side role checks).
 */
import type { BugReportDTO, Role, SessionUser } from "@/lib/types";

function hasRole(user: SessionUser | null | undefined, roles: Role[]): boolean {
  return !!user && roles.includes(user.role);
}

/** REPORTER / PRODUCT_QA / ADMIN can log new bug reports (FR-01). */
export const canCreate = (user: SessionUser | null | undefined) =>
  hasRole(user, ["REPORTER", "PRODUCT_QA", "ADMIN"]);

/** PRODUCT_QA / ADMIN decide Bug / By design / Need info (FR-02). */
export const canTriage = (user: SessionUser | null | undefined) =>
  hasRole(user, ["PRODUCT_QA", "ADMIN"]);

/** DEVELOPER / ADMIN record root cause (FR-02.2). */
export const canEditCause = (user: SessionUser | null | undefined) =>
  hasRole(user, ["DEVELOPER", "ADMIN"]);

/** PRODUCT_QA / DEVELOPER / ADMIN drive the workflow state machine (FR-03). */
export const canManageStatus = (user: SessionUser | null | undefined) =>
  hasRole(user, ["PRODUCT_QA", "DEVELOPER", "ADMIN"]);

/** PRODUCT_QA / ADMIN assign tickets (FR-03.4). */
export const canAssign = (user: SessionUser | null | undefined) =>
  hasRole(user, ["PRODUCT_QA", "ADMIN"]);

/** ADMIN always; PRODUCT_QA on any non-closed report; REPORTER only on own, non-closed reports (FR-01.6). */
export function canEditReporterFields(
  user: SessionUser | null | undefined,
  bug: BugReportDTO,
): boolean {
  if (!user) return false;
  if (user.role === "ADMIN") return true;
  if (user.role === "PRODUCT_QA") return bug.workflowStatus !== "DONE_PRODUCTION";
  return (
    user.role === "REPORTER" &&
    bug.reporter.id === user.id &&
    bug.workflowStatus !== "DONE_PRODUCTION"
  );
}

/** ADMIN only (FR-06). */
export const canDeleteBug = (user: SessionUser | null | undefined) =>
  user?.role === "ADMIN";

/** ADMIN / PRODUCT_QA (FR-04.2). */
export const canExport = (user: SessionUser | null | undefined) =>
  hasRole(user, ["ADMIN", "PRODUCT_QA"]);

/** ADMIN only (FR-05). */
export const canImport = (user: SessionUser | null | undefined) =>
  user?.role === "ADMIN";
