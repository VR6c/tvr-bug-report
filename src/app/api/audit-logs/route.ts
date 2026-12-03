/**
 * GET /api/audit-logs — paginated audit trail (ADMIN / PRODUCT_QA only).
 * Optional filters: bugReportId, page, pageSize.
 */
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { badRequest, requireRole } from "@/lib/auth";
import { serializeAuditLog } from "@/lib/bug-serializer";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  bugReportId: z.coerce.number().int().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

export async function GET(request: Request) {
  try {
    const ctx = await requireRole(["ADMIN", "PRODUCT_QA"]);
    if ("response" in ctx) return ctx.response;

    const url = new URL(request.url);
    const parsed = querySchema.safeParse(Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Invalid query parameters");
    }
    const q = parsed.data;

    const where: Prisma.AuditLogWhereInput = {};
    if (q.bugReportId !== undefined) where.bugReportId = q.bugReportId;

    const [rows, total] = await Promise.all([
      db.auditLog.findMany({
        where,
        orderBy: { changedAt: "desc" },
        include: { user: true },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      db.auditLog.count({ where }),
    ]);

    return NextResponse.json({
      data: rows.map(serializeAuditLog),
      total,
      page: q.page,
      pageSize: q.pageSize,
    });
  } catch (error) {
    console.error("GET /api/audit-logs failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
