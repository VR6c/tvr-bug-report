/**
 * GET /api/stats — dashboard counters over the bug_reports table.
 */
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireUser, serverError } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const ctx = await requireUser();
    if ("response" in ctx) return ctx.response;

    // One grouped query instead of nine counts: a single database round trip.
    const groups = await db.bugReport.groupBy({
      by: ["triageClassification", "workflowStatus"],
      _count: { _all: true },
    });

    let total = 0;
    let doneProduction = 0;
    let pendingTriage = 0;
    let confirmedBugs = 0;
    let byDesign = 0;
    let needInfo = 0;
    let inProgress = 0;
    let readyForQa = 0;
    for (const g of groups) {
      const n = g._count._all;
      const isClosed = g.workflowStatus === "DONE_PRODUCTION";
      total += n;
      if (isClosed) doneProduction += n;
      if (g.workflowStatus === "IN_PROGRESS") inProgress += n;
      if (g.workflowStatus === "READY_FOR_QA") readyForQa += n;
      if (g.triageClassification === "PENDING" && !isClosed) pendingTriage += n;
      if (g.triageClassification === "BUG") confirmedBugs += n;
      if (g.triageClassification === "BY_DESIGN") byDesign += n;
      if (g.triageClassification === "NEED_INFO") needInfo += n;
    }
    const open = total - doneProduction;

    return NextResponse.json({
      total,
      open,
      pendingTriage,
      confirmedBugs,
      byDesign,
      needInfo,
      inProgress,
      readyForQa,
      doneProduction,
    });
  } catch (error) {
    return serverError("GET /api/stats", error);
  }
}
