/**
 * BITS — Prisma -> DTO serializers shared by the API route handlers.
 * All dates are converted to ISO-8601 UTC instants; enums are mapped as-is
 * (stored as validated plain strings).
 */
import { Prisma, type User } from "@prisma/client";
import { isSafeAttachmentUrl } from "./attachments";
import type {
  AuditLogDTO,
  BugReportDTO,
  CommentDTO,
  NotificationDTO,
  Role,
  TriageClassification,
  UserDTO,
  WorkflowStatus,
} from "./types";

/** BugReport row including the relations every bug endpoint returns. */
export type BugWithRelations = Prisma.BugReportGetPayload<{
  include: { feature: true; reporter: true; assignee: true };
}>;

/** AuditLog row including the acting user (changedByUser). */
export type AuditLogWithRelations = Prisma.AuditLogGetPayload<{
  include: { user: true };
}>;

/**
 * Structural shape of a Notification row — avoids requiring a GetPayload
 * variant while still accepting plain Prisma Notification records.
 */
export interface NotificationLike {
  id: number;
  bugReportId: number;
  message: string;
  type: string;
  isRead: boolean;
  createdAt: Date;
}

/**
 * Safely parse the attachmentUrls JSON column into a string array. Anything
 * that is not an uploaded-file URL (e.g. legacy `javascript:` values) is dropped.
 */
export function parseAttachmentUrls(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is string => typeof item === "string" && isSafeAttachmentUrl(item),
    );
  } catch {
    return [];
  }
}

export function serializeBug(bug: BugWithRelations): BugReportDTO {
  return {
    id: bug.id,
    featureId: bug.featureId,
    feature: {
      id: bug.feature.id,
      name: bug.feature.name,
      isActive: bug.feature.isActive,
    },
    screenName: bug.screenName,
    issueSummary: bug.issueSummary,
    expectedBehavior: bug.expectedBehavior,
    actualResult: bug.actualResult,
    triageClassification: bug.triageClassification as TriageClassification,
    likelyCause: bug.likelyCause,
    fixRequirement: bug.fixRequirement,
    clientName: bug.clientName,
    appVersion: bug.appVersion,
    deviceOsInfo: bug.deviceOsInfo,
    attachmentUrls: parseAttachmentUrls(bug.attachmentUrls),
    occurredAt: bug.occurredAt.toISOString(),
    workflowStatus: bug.workflowStatus as WorkflowStatus,
    reporter: {
      id: bug.reporter.id,
      fullName: bug.reporter.fullName,
      role: bug.reporter.role as Role,
    },
    assignee: bug.assignee
      ? {
          id: bug.assignee.id,
          fullName: bug.assignee.fullName,
          role: bug.assignee.role as Role,
        }
      : null,
    createdAt: bug.createdAt.toISOString(),
    updatedAt: bug.updatedAt.toISOString(),
  };
}

export function serializeAuditLog(log: AuditLogWithRelations): AuditLogDTO {
  return {
    id: log.id,
    bugReportId: log.bugReportId,
    fieldName: log.fieldName,
    oldValue: log.oldValue,
    newValue: log.newValue,
    changedAt: log.changedAt.toISOString(),
    changedByUser: {
      id: log.user.id,
      fullName: log.user.fullName,
      role: log.user.role as Role,
    },
  };
}

/** Comment row including its author. */
export type CommentWithAuthor = Prisma.CommentGetPayload<{ include: { author: true } }>;

export function serializeComment(
  comment: CommentWithAuthor,
  usersById: Map<number, { id: number; fullName: string }> = new Map(),
): CommentDTO {
  return {
    id: comment.id,
    bugReportId: comment.bugReportId,
    parentId: comment.parentId,
    body: comment.body,
    createdAt: comment.createdAt.toISOString(),
    author: {
      id: comment.author.id,
      fullName: comment.author.fullName,
      role: comment.author.role as Role,
    },
    attachmentUrls: parseAttachmentUrls(comment.attachmentUrls),
    mentions: comment.mentionedUserIds.flatMap((id) => {
      const user = usersById.get(id);
      return user ? [{ id: user.id, fullName: user.fullName }] : [];
    }),
  };
}

export function serializeNotification(notification: NotificationLike): NotificationDTO {
  return {
    id: notification.id,
    bugReportId: notification.bugReportId,
    message: notification.message,
    type: notification.type as NotificationDTO["type"],
    isRead: notification.isRead,
    createdAt: notification.createdAt.toISOString(),
  };
}

export function toUserDTO(user: User): UserDTO {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    role: user.role as Role,
    isActive: user.isActive,
    createdAt: user.createdAt.toISOString(),
  };
}
