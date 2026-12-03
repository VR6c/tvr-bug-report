/**
 * GET  /api/bugs — paginated, filterable, sortable bug list (NFR-03).
 * POST /api/bugs — create a bug report (REPORTER / PRODUCT_QA / ADMIN).
 */
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { attachmentUrlsSchema } from "@/lib/attachments";
import { badRequest, requireRole, requireUser } from "@/lib/auth";
import { serializeBug } from "@/lib/bug-serializer";
import { ictDayEndUtc, ictDayStartUtc } from "@/lib/ict";
import { ALLOWED_STATUS_TRANSITIONS, TRIAGE_CLASSIFICATIONS, WORKFLOW_STATUSES } from "@/lib/types";
import type { WorkflowStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().optional(),
  featureId: z.coerce.number().int().optional(),
  classification: z.enum(TRIAGE_CLASSIFICATIONS).optional(),
  status: z.enum(WORKFLOW_STATUSES).optional(),
  clientName: z.string().optional(),
  dateFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "dateFrom must be a YYYY-MM-DD date")
    .optional(),
  dateTo: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "dateTo must be a YYYY-MM-DD date")
    .optional(),
  reporterId: z.coerce.number().int().optional(),
  assigneeId: z.coerce.number().int().optional(),
  sortBy: z
    .enum([
      "id",
      "featureId",
      "screenName",
      "triageClassification",
      "workflowStatus",
      "occurredAt",
      "createdAt",
    ])
    .default("id"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

type SortField =
  | "id"
  | "featureId"
  | "screenName"
  | "triageClassification"
  | "workflowStatus"
  | "occurredAt"
  | "createdAt";

function buildOrderBy(
  sortBy: SortField,
  sortOrder: "asc" | "desc",
): Prisma.BugReportOrderByWithRelationInput {
  switch (sortBy) {
    case "id":
      return { id: sortOrder };
    case "featureId":
      return { featureId: sortOrder };
    case "screenName":
      return { screenName: sortOrder };
    case "triageClassification":
      return { triageClassification: sortOrder };
    case "workflowStatus":
      return { workflowStatus: sortOrder };
    case "occurredAt":
      return { occurredAt: sortOrder };
    case "createdAt":
      return { createdAt: sortOrder };
    default:
      return { id: sortOrder };
  }
}

/** Optional free-text fields are stored as NULL when empty/whitespace-only. */
function normalizeNullableText(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export async function GET(request: Request) {
  try {
    const ctx = await requireUser();
    if ("response" in ctx) return ctx.response;

    const url = new URL(request.url);
    const parsed = querySchema.safeParse(Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Invalid query parameters");
    }
    const q = parsed.data;

    const where: Prisma.BugReportWhereInput = {};

    const search = q.search?.trim();
    if (search) {
      where.OR = [
        { issueSummary: { contains: search, mode: "insensitive" } },
        { expectedBehavior: { contains: search, mode: "insensitive" } },
        { actualResult: { contains: search, mode: "insensitive" } },
        { screenName: { contains: search, mode: "insensitive" } },
        { clientName: { contains: search, mode: "insensitive" } },
      ];
    }

    if (q.featureId !== undefined) where.featureId = q.featureId;
    if (q.classification) where.triageClassification = q.classification;
    if (q.status) where.workflowStatus = q.status;

    const clientName = q.clientName?.trim();
    if (clientName) where.clientName = { contains: clientName, mode: "insensitive" };

    if (q.dateFrom || q.dateTo) {
      const start = q.dateFrom ? ictDayStartUtc(q.dateFrom) : null;
      const end = q.dateTo ? ictDayEndUtc(q.dateTo) : null;
      if (q.dateFrom && (!start || Number.isNaN(start.getTime()))) {
        return badRequest("Invalid dateFrom value");
      }
      if (q.dateTo && (!end || Number.isNaN(end.getTime()))) {
        return badRequest("Invalid dateTo value");
      }
      const occurredAt: Prisma.DateTimeFilter = {};
      if (start) occurredAt.gte = start;
      if (end) occurredAt.lte = end;
      where.occurredAt = occurredAt;
    }

    if (q.reporterId !== undefined) where.reporterId = q.reporterId;
    if (q.assigneeId !== undefined) where.assigneeId = q.assigneeId;

    const [rows, total] = await Promise.all([
      db.bugReport.findMany({
        where,
        include: { feature: true, reporter: true, assignee: true },
        relationLoadStrategy: "join",
        orderBy: buildOrderBy(q.sortBy, q.sortOrder),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      db.bugReport.count({ where }),
    ]);

    return NextResponse.json({
      data: rows.map(serializeBug),
      total,
      page: q.page,
      pageSize: q.pageSize,
    });
  } catch (error) {
    console.error("GET /api/bugs failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

const createBugSchema = z.object({
  featureId: z.number().int(),
  screenName: z.string().min(1, "Screen name is required").max(150),
  issueSummary: z.string().min(1, "Issue summary is required").max(5000),
  expectedBehavior: z.string().min(1, "Expected behavior is required").max(5000),
  actualResult: z.string().min(1, "Actual result is required").max(5000),
  clientName: z.string().max(100).nullish(),
  appVersion: z.string().max(50).nullish(),
  deviceOsInfo: z.string().max(150).nullish(),
  occurredAt: z.string().min(1, "Occurred At is required"),
  attachmentUrls: attachmentUrlsSchema.default([]),
  workflowStatus: z.enum(WORKFLOW_STATUSES).optional(),
  assigneeId: z.number().int().nullish(),
});

export async function POST(request: Request) {
  try {
    const ctx = await requireRole(["REPORTER", "PRODUCT_QA", "ADMIN"]);
    if ("response" in ctx) return ctx.response;

    let raw: unknown;
    try {
      raw = await request.json();
    } catch {
      return badRequest("Invalid JSON body");
    }
    const parsed = createBugSchema.safeParse(raw);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Invalid request body");
    }
    const body = parsed.data;

    const feature = await db.feature.findUnique({ where: { id: body.featureId } });
    if (!feature || !feature.isActive) {
      return badRequest("Selected feature is not available");
    }

    const occurredAt = new Date(body.occurredAt);
    if (Number.isNaN(occurredAt.getTime())) {
      return badRequest("Occurred At is not a valid datetime");
    }

    // Status and assignee are QA-only, same as on PATCH.
    const canSetTriageFields = ctx.user.role === "PRODUCT_QA" || ctx.user.role === "ADMIN";
    const wantsStatus = body.workflowStatus !== undefined && body.workflowStatus !== "NEW";
    const wantsAssignee = body.assigneeId !== undefined && body.assigneeId !== null;
    if ((wantsStatus || wantsAssignee) && !canSetTriageFields) {
      return NextResponse.json(
        { error: "Only Product QA or Admin can set status or assignee" },
        { status: 403 },
      );
    }
    if (
      wantsStatus &&
      ctx.user.role !== "ADMIN" &&
      !ALLOWED_STATUS_TRANSITIONS.NEW.includes(body.workflowStatus!)
    ) {
      return badRequest("A new ticket can only start as New, Triaged or In Progress");
    }
    if (wantsAssignee) {
      const assigneeUser = await db.user.findUnique({ where: { id: body.assigneeId! } });
      if (!assigneeUser || !assigneeUser.isActive) {
        return badRequest("Assignee must be an existing active user");
      }
    }

    const bug = await db.bugReport.create({
      data: {
        featureId: body.featureId,
        screenName: body.screenName,
        issueSummary: body.issueSummary,
        expectedBehavior: body.expectedBehavior,
        actualResult: body.actualResult,
        clientName: normalizeNullableText(body.clientName) ?? null,
        appVersion: normalizeNullableText(body.appVersion) ?? null,
        deviceOsInfo: normalizeNullableText(body.deviceOsInfo) ?? null,
        attachmentUrls: JSON.stringify(body.attachmentUrls),
        occurredAt,
        // triageClassification defaults to PENDING, workflowStatus to NEW.
        ...(wantsStatus ? { workflowStatus: body.workflowStatus } : {}),
        ...(wantsAssignee ? { assigneeId: body.assigneeId! } : {}),
        reporterId: ctx.user.id,
      },
      include: { feature: true, reporter: true, assignee: true },
    });

    return NextResponse.json({ bug: serializeBug(bug) }, { status: 201 });
  } catch (error) {
    console.error("POST /api/bugs failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
