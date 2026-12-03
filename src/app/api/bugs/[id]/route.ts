/**
 * GET    /api/bugs/[id] — bug detail with the full audit trail.
 * PATCH  /api/bugs/[id] — RBAC-guarded edit with workflow state machine,
 *                         audit logging and notifications (FR-02 / FR-03, NFR-02).
 * DELETE /api/bugs/[id] — admin-only hard delete (cascades audit + notifications + comments).
 */
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { attachmentUrlsSchema } from "@/lib/attachments";
import { badRequest, forbidden, notFound, requireRole, requireUser } from "@/lib/auth";
import { parseAttachmentUrls, serializeAuditLog, serializeBug } from "@/lib/bug-serializer";
import {
  FIELD_LABELS,
  REPORTER_FIELDS,
  fieldsAllowedForRole,
  isTransitionAllowed,
  resolveRequestedStatus,
} from "@/lib/bug-rules";
import { formatICT } from "@/lib/ict";
import {
  TRIAGE_CLASSIFICATIONS,
  TRIAGE_LABELS,
  WORKFLOW_LABELS,
  WORKFLOW_STATUSES,
} from "@/lib/types";
import type { BugPatchPayload, Role, TriageClassification, WorkflowStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

/* ------------------------------ field metadata ----------------------------- */

function hasOwnKey(obj: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

/** Optional free-text fields are stored as NULL when empty/whitespace-only. */
function normalizeNullableText(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

const patchSchema = z.object({
  featureId: z.number().int().optional(),
  screenName: z.string().min(1).max(150).optional(),
  issueSummary: z.string().min(1).max(5000).optional(),
  expectedBehavior: z.string().min(1).max(5000).optional(),
  actualResult: z.string().min(1).max(5000).optional(),
  clientName: z.string().max(100).nullish(),
  appVersion: z.string().max(50).nullish(),
  deviceOsInfo: z.string().max(150).nullish(),
  occurredAt: z.string().min(1).optional(),
  attachmentUrls: attachmentUrlsSchema.optional(),
  triageClassification: z.enum(TRIAGE_CLASSIFICATIONS).optional(),
  likelyCause: z.string().max(5000).nullish(),
  fixRequirement: z.string().max(5000).nullish(),
  workflowStatus: z.enum(WORKFLOW_STATUSES).optional(),
  assigneeId: z.number().int().nullish(),
});

/* ---------------------------------- GET ----------------------------------- */

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireUser();
    if ("response" in ctx) return ctx.response;

    const { id } = await params;
    const bugId = Number(id);
    if (!Number.isInteger(bugId) || bugId <= 0) return notFound("Bug report not found");

    const bug = await db.bugReport.findUnique({
      where: { id: bugId },
      include: {
        feature: true,
        reporter: true,
        assignee: true,
        auditLogs: {
          take: 200,
          orderBy: { changedAt: "desc" },
          include: { user: true },
        },
      },
    });
    if (!bug) return notFound("Bug report not found");

    const { auditLogs, ...report } = bug;
    return NextResponse.json({
      bug: serializeBug(report),
      auditLogs: auditLogs.map(serializeAuditLog),
    });
  } catch (error) {
    console.error("GET /api/bugs/[id] failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/* --------------------------------- PATCH ---------------------------------- */

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireUser();
    if ("response" in ctx) return ctx.response;
    const user = ctx.user;

    const { id } = await params;
    const bugId = Number(id);
    if (!Number.isInteger(bugId) || bugId <= 0) return notFound("Bug report not found");

    let raw: unknown;
    try {
      raw = await request.json();
    } catch {
      return badRequest("Invalid JSON body");
    }
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
      return badRequest("Invalid request body");
    }
    const rawObj = raw as Record<string, unknown>;

    const parsed = patchSchema.safeParse(raw);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Invalid request body");
    }
    const body: BugPatchPayload = parsed.data;

    const bug = await db.bugReport.findUnique({
      where: { id: bugId },
      include: { feature: true, reporter: true, assignee: true },
    });
    if (!bug) return notFound("Bug report not found");

    /* ------------------- role-based field permission check ------------------ */

    const presentFields = Object.keys(FIELD_LABELS).filter((key) => hasOwnKey(rawObj, key));
    const allowed = fieldsAllowedForRole(user.role);

    if (user.role === "REPORTER" && presentFields.length > 0) {
      if (bug.reporterId !== user.id) {
        return forbidden("You can only edit your own bug reports");
      }
      if (bug.workflowStatus === "CLOSED") {
        return badRequest("Closed tickets are read-only", 422);
      }
    }
    if (
      user.role === "PRODUCT_QA" &&
      bug.workflowStatus === "CLOSED" &&
      presentFields.some((f) => (REPORTER_FIELDS as readonly string[]).includes(f))
    ) {
      return badRequest("Closed tickets are read-only", 422);
    }
    for (const field of presentFields) {
      if (!allowed.has(field)) {
        return forbidden(`Field '${FIELD_LABELS[field]}' cannot be edited by your role`);
      }
    }

    /* --------------------------- value validation --------------------------- */

    let nextFeature: { id: number; name: string } | null = null;
    if (body.featureId !== undefined) {
      nextFeature = await db.feature.findUnique({ where: { id: body.featureId } });
      if (!nextFeature) return badRequest("Selected feature is not available");
    }

    let nextAssignee: { id: number; fullName: string } | null = null;
    if (body.assigneeId !== undefined && body.assigneeId !== null) {
      const assigneeUser = await db.user.findUnique({ where: { id: body.assigneeId } });
      if (!assigneeUser || !assigneeUser.isActive) {
        return badRequest("Assignee must be an existing active user");
      }
      nextAssignee = assigneeUser;
    }

    let nextOccurredAt: Date | null = null;
    if (body.occurredAt !== undefined) {
      nextOccurredAt = new Date(body.occurredAt);
      if (Number.isNaN(nextOccurredAt.getTime())) {
        return badRequest("Occurred At is not a valid datetime");
      }
    }

    /* ---------------------- workflow state machine (FR-03.3) ---------------- */

    const currentStatus = bug.workflowStatus as WorkflowStatus;
    const nextStatus = resolveRequestedStatus(body.triageClassification, body.workflowStatus);

    if (nextStatus && nextStatus !== currentStatus) {
      // ADMIN has full access: may move a ticket to any status (incl. reopening).
      if (
        user.role !== "ADMIN" &&
        !isTransitionAllowed(currentStatus, nextStatus, body.triageClassification)
      ) {
        return badRequest(
          `Cannot move ticket from '${WORKFLOW_LABELS[currentStatus]}' to '${WORKFLOW_LABELS[nextStatus]}'`,
          422,
        );
      }
      if (nextStatus === "READY_FOR_QA") {
        const resultingFix =
          body.fixRequirement !== undefined
            ? normalizeNullableText(body.fixRequirement)
            : bug.fixRequirement;
        if (!resultingFix || resultingFix.trim() === "") {
          return badRequest("Fix requirement is required before moving to Ready for QA", 422);
        }
      }
    }

    /* --------------------- build update data + audit trail ------------------ */

    const data: Prisma.BugReportUncheckedUpdateInput = {};
    const auditEntries: { fieldName: string; oldValue: string | null; newValue: string | null }[] = [];

    if (body.featureId !== undefined && nextFeature && body.featureId !== bug.featureId) {
      data.featureId = body.featureId;
      auditEntries.push({
        fieldName: "Feature",
        oldValue: bug.feature.name,
        newValue: nextFeature.name,
      });
    }

    if (body.screenName !== undefined && body.screenName !== bug.screenName) {
      data.screenName = body.screenName;
      auditEntries.push({
        fieldName: "Screen (Portal)",
        oldValue: bug.screenName,
        newValue: body.screenName,
      });
    }

    if (body.issueSummary !== undefined && body.issueSummary !== bug.issueSummary) {
      data.issueSummary = body.issueSummary;
      auditEntries.push({
        fieldName: "Issue",
        oldValue: bug.issueSummary,
        newValue: body.issueSummary,
      });
    }

    if (body.expectedBehavior !== undefined && body.expectedBehavior !== bug.expectedBehavior) {
      data.expectedBehavior = body.expectedBehavior;
      auditEntries.push({
        fieldName: "Expected",
        oldValue: bug.expectedBehavior,
        newValue: body.expectedBehavior,
      });
    }

    if (body.actualResult !== undefined && body.actualResult !== bug.actualResult) {
      data.actualResult = body.actualResult;
      auditEntries.push({
        fieldName: "Result",
        oldValue: bug.actualResult,
        newValue: body.actualResult,
      });
    }

    if (
      body.triageClassification !== undefined &&
      body.triageClassification !== bug.triageClassification
    ) {
      data.triageClassification = body.triageClassification;
      auditEntries.push({
        fieldName: "Triage classification",
        oldValue: TRIAGE_LABELS[bug.triageClassification as TriageClassification],
        newValue: TRIAGE_LABELS[body.triageClassification],
      });
    }

    const likelyCause = normalizeNullableText(body.likelyCause);
    if (likelyCause !== undefined && likelyCause !== bug.likelyCause) {
      data.likelyCause = likelyCause;
      auditEntries.push({
        fieldName: "Likely cause",
        oldValue: bug.likelyCause,
        newValue: likelyCause,
      });
    }

    const fixRequirement = normalizeNullableText(body.fixRequirement);
    if (fixRequirement !== undefined && fixRequirement !== bug.fixRequirement) {
      data.fixRequirement = fixRequirement;
      auditEntries.push({
        fieldName: "Fix requirement",
        oldValue: bug.fixRequirement,
        newValue: fixRequirement,
      });
    }

    const clientName = normalizeNullableText(body.clientName);
    if (clientName !== undefined && clientName !== bug.clientName) {
      data.clientName = clientName;
      auditEntries.push({
        fieldName: "Client Name",
        oldValue: bug.clientName,
        newValue: clientName,
      });
    }

    const appVersion = normalizeNullableText(body.appVersion);
    if (appVersion !== undefined && appVersion !== bug.appVersion) {
      data.appVersion = appVersion;
      auditEntries.push({
        fieldName: "App Version",
        oldValue: bug.appVersion,
        newValue: appVersion,
      });
    }

    const deviceOsInfo = normalizeNullableText(body.deviceOsInfo);
    if (deviceOsInfo !== undefined && deviceOsInfo !== bug.deviceOsInfo) {
      data.deviceOsInfo = deviceOsInfo;
      auditEntries.push({
        fieldName: "Device / OS",
        oldValue: bug.deviceOsInfo,
        newValue: deviceOsInfo,
      });
    }

    if (nextOccurredAt && nextOccurredAt.getTime() !== bug.occurredAt.getTime()) {
      data.occurredAt = nextOccurredAt;
      auditEntries.push({
        fieldName: "Occurred At",
        oldValue: formatICT(bug.occurredAt),
        newValue: formatICT(nextOccurredAt),
      });
    }

    if (body.attachmentUrls !== undefined) {
      const oldUrls = parseAttachmentUrls(bug.attachmentUrls);
      if (JSON.stringify(oldUrls) !== JSON.stringify(body.attachmentUrls)) {
        data.attachmentUrls = JSON.stringify(body.attachmentUrls);
        auditEntries.push({
          fieldName: "Attachments",
          oldValue: `${oldUrls.length} file(s)`,
          newValue: `${body.attachmentUrls.length} file(s)`,
        });
      }
    }

    if (nextStatus && nextStatus !== currentStatus) {
      data.workflowStatus = nextStatus;
      auditEntries.push({
        fieldName: "Workflow status",
        oldValue: WORKFLOW_LABELS[currentStatus],
        newValue: WORKFLOW_LABELS[nextStatus],
      });
    }

    if (body.assigneeId !== undefined && body.assigneeId !== bug.assigneeId) {
      data.assigneeId = body.assigneeId;
      auditEntries.push({
        fieldName: "Assignee",
        oldValue: bug.assignee?.fullName ?? "",
        newValue: nextAssignee?.fullName ?? "",
      });
    }

    /* --------------------------- notifications ------------------------------ */

    const notifications: {
      userId: number;
      bugReportId: number;
      message: string;
      type: string;
    }[] = [];
    const effectiveIssueSummary = body.issueSummary ?? bug.issueSummary;

    if (
      body.triageClassification !== undefined &&
      body.triageClassification !== bug.triageClassification &&
      body.triageClassification === "NEED_INFO"
    ) {
      notifications.push({
        userId: bug.reporterId,
        bugReportId: bugId,
        type: "NEED_INFO",
        message: `Ticket #${bugId} needs more info: "${effectiveIssueSummary.slice(0, 80)}" — please add details and respond.`,
      });
    }

    if (nextStatus && nextStatus !== currentStatus && nextStatus === "READY_FOR_QA") {
      const readyMessage = `Ticket #${bugId} is ready for QA verification.`;
      notifications.push({
        userId: bug.reporterId,
        bugReportId: bugId,
        type: "READY_FOR_QA",
        message: readyMessage,
      });
      const resultingAssignee =
        body.assigneeId !== undefined
          ? body.assigneeId === null
            ? null
            : nextAssignee
          : bug.assignee;
      if (resultingAssignee) {
        notifications.push({
          userId: resultingAssignee.id,
          bugReportId: bugId,
          type: "READY_FOR_QA",
          message: readyMessage,
        });
      }
    }

    if (
      body.assigneeId !== undefined &&
      body.assigneeId !== null &&
      body.assigneeId !== bug.assigneeId &&
      nextAssignee
    ) {
      notifications.push({
        userId: nextAssignee.id,
        bugReportId: bugId,
        type: "ASSIGNED",
        message: `Ticket #${bugId} has been assigned to you.`,
      });
    }

    // Never notify the acting user about their own change.
    const outgoing = notifications.filter((n) => n.userId !== user.id);

    /* -------------------------- persist everything -------------------------- */

    const updated = await db.$transaction(async (tx) => {
      const row = await tx.bugReport.update({
        where: { id: bugId },
        data,
        include: { feature: true, reporter: true, assignee: true },
      });
      if (auditEntries.length > 0) {
        await tx.auditLog.createMany({
          data: auditEntries.map((entry) => ({
            bugReportId: bugId,
            changedBy: user.id,
            fieldName: entry.fieldName,
            oldValue: entry.oldValue,
            newValue: entry.newValue,
          })),
        });
      }
      for (const notification of outgoing) {
        await tx.notification.create({ data: notification });
      }
      return row;
    });

    return NextResponse.json({ bug: serializeBug(updated) });
  } catch (error) {
    console.error("PATCH /api/bugs/[id] failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/* --------------------------------- DELETE --------------------------------- */

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireRole(["ADMIN"]);
    if ("response" in ctx) return ctx.response;

    const { id } = await params;
    const bugId = Number(id);
    if (!Number.isInteger(bugId) || bugId <= 0) return notFound("Bug report not found");

    const bug = await db.bugReport.findUnique({ where: { id: bugId }, select: { id: true } });
    if (!bug) return notFound("Bug report not found");

    await db.$transaction([
      db.auditLog.deleteMany({ where: { bugReportId: bugId } }),
      db.notification.deleteMany({ where: { bugReportId: bugId } }),
      db.comment.deleteMany({ where: { bugReportId: bugId } }),
      db.bugReport.delete({ where: { id: bugId } }),
    ]);

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/bugs/[id] failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
