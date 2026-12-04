/**
 * BITS — GET /api/export (FR-04.3)
 *
 * Streams the filtered bug report dataset as a styled .xlsx workbook.
 * Accepts the same filter query params as the grid list endpoint, but no
 * pagination: ALL matching rows are exported (hard cap 10000).
 * Roles: ADMIN + PRODUCT_QA. Timestamps are rendered in ICT (UTC+7) — NFR-04.
 */
import ExcelJS from "exceljs";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { formatICT, ictDayEndUtc, ictDayStartUtc } from "@/lib/ict";
import {
  TRIAGE_CLASSIFICATIONS,
  WORKFLOW_STATUSES,
  XLSX_COLUMNS,
  type TriageClassification,
  type WorkflowStatus,
} from "@/lib/types";
import { parseAttachmentUrls } from "@/lib/bug-serializer";
import { getUploadsStorage } from "@/lib/storage";
import {
  BUG_REPORT_SHEET_NAME,
  bugReportToRow,
  embedAttachmentPreviews,
  configureSheet,
  styleDataRow,
  styleHeaderRow,
} from "@/lib/xlsx";
import { limitUser } from "@/lib/rate-limit-db";

export const dynamic = "force-dynamic";

const MAX_EXPORT_ROWS = 10000;

const SORT_FIELDS = [
  "id",
  "featureId",
  "screenName",
  "triageClassification",
  "workflowStatus",
  "occurredAt",
  "createdAt",
] as const;

type SortField = (typeof SORT_FIELDS)[number];

function isSortField(value: string): value is SortField {
  return (SORT_FIELDS as readonly string[]).includes(value);
}

function parseId(raw: string | null): number | null {
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function GET(request: Request) {
  const ctx = await requireRole(["ADMIN", "PRODUCT_QA"]);
  if ("response" in ctx) return ctx.response;
  const limited = await limitUser("export", ctx.user.id, 10, 10 * 60_000);
  if (limited) return limited;

  try {
    const { searchParams } = new URL(request.url);

    /* ----------------------- Build the Prisma filter ----------------------- */
    const where: Prisma.BugReportWhereInput = {};

    const search = searchParams.get("search")?.trim();
    if (search) {
      where.OR = [
        { screenName: { contains: search, mode: "insensitive" } },
        { issueSummary: { contains: search, mode: "insensitive" } },
        { expectedBehavior: { contains: search, mode: "insensitive" } },
        { actualResult: { contains: search, mode: "insensitive" } },
      ];
    }

    const featureId = parseId(searchParams.get("featureId"));
    if (featureId !== null) where.featureId = featureId;

    const classification = searchParams.get("classification");
    if (classification && (TRIAGE_CLASSIFICATIONS as string[]).includes(classification)) {
      where.triageClassification = classification as TriageClassification;
    }

    const status = searchParams.get("status");
    if (status && (WORKFLOW_STATUSES as string[]).includes(status)) {
      where.workflowStatus = status as WorkflowStatus;
    }

    const clientName = searchParams.get("clientName")?.trim();
    if (clientName) where.clientName = { contains: clientName, mode: "insensitive" };

    // ICT day strings ('YYYY-MM-DD') map onto full-day UTC ranges on occurredAt.
    const dateFromRaw = searchParams.get("dateFrom");
    const dateToRaw = searchParams.get("dateTo");
    const occurredAt: Prisma.DateTimeFilter = {};
    if (dateFromRaw && /^\d{4}-\d{2}-\d{2}$/.test(dateFromRaw)) {
      const from = ictDayStartUtc(dateFromRaw);
      if (from) occurredAt.gte = from;
    }
    if (dateToRaw && /^\d{4}-\d{2}-\d{2}$/.test(dateToRaw)) {
      const to = ictDayEndUtc(dateToRaw);
      if (to) occurredAt.lte = to;
    }
    if (occurredAt.gte || occurredAt.lte) where.occurredAt = occurredAt;

    const reporterId = parseId(searchParams.get("reporterId"));
    if (reporterId !== null) where.reporterId = reporterId;

    const assigneeId = parseId(searchParams.get("assigneeId"));
    if (assigneeId !== null) where.assigneeId = assigneeId;

    const sortByRaw = searchParams.get("sortBy") ?? "id";
    const sortBy: SortField = isSortField(sortByRaw) ? sortByRaw : "id";
    const sortOrder: "asc" | "desc" = searchParams.get("sortOrder") === "asc" ? "asc" : "desc";

    /* ----------------------------- Fetch rows ------------------------------ */
    const bugs = await db.bugReport.findMany({
      where,
      include: { feature: true, reporter: true, assignee: true },
      orderBy: { [sortBy]: sortOrder } as Prisma.BugReportOrderByWithRelationInput,
      take: MAX_EXPORT_ROWS,
    });

    /* ---------------------------- Build workbook --------------------------- */
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet(BUG_REPORT_SHEET_NAME);

    // Row 1: headers in the exact shared column order.
    sheet.addRow([...XLSX_COLUMNS]);
    styleHeaderRow(sheet);

    const storage = getUploadsStorage();
    const load = async (name: string) => Buffer.from(await (await storage.download(name)).arrayBuffer());

    for (const bug of bugs) {
      const attachmentUrls = parseAttachmentUrls(bug.attachmentUrls);
      const row = sheet.addRow(bugReportToRow({ ...bug, attachmentUrls }));
      styleDataRow(row);
      await embedAttachmentPreviews(workbook, sheet, row.number, attachmentUrls, load);
    }

    configureSheet(sheet);

    const buffer = await workbook.xlsx.writeBuffer();

    // Filename uses today's ICT date (NFR-04): bug-report-YYYY-MM-DD.xlsx
    const filename = `bug-report-${formatICT(new Date()).slice(0, 10)}.xlsx`;

    return new Response(new Uint8Array(buffer as ArrayBuffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("GET /api/export failed:", error);
    return Response.json({ error: "Failed to generate export" }, { status: 500 });
  }
}
