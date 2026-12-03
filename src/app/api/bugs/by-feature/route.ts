/**
 * GET /api/bugs/by-feature — per-feature bug report aggregates powering the
 * "List Bug Report by Feature" view (feature KPI cards + drill-down counts).
 * Readable by every authenticated role; no field-level RBAC needed (read-only).
 */
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import type { FeatureStatsDTO } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const ctx = await requireUser();
    if ("response" in ctx) return ctx.response;

    // Two indexed group-bys + feature lookup; merged in memory (small N).
    const [features, byTriage, byStatus] = await Promise.all([
      db.feature.findMany({ orderBy: { name: "asc" } }),
      db.bugReport.groupBy({
        by: ["featureId", "triageClassification"],
        _count: { _all: true },
      }),
      db.bugReport.groupBy({
        by: ["featureId", "workflowStatus"],
        _count: { _all: true },
      }),
    ]);

    const data: FeatureStatsDTO[] = features.map((feature) => {
      const stats: FeatureStatsDTO = {
        id: feature.id,
        name: feature.name,
        isActive: feature.isActive,
        total: 0,
        open: 0,
        pendingTriage: 0,
        confirmedBugs: 0,
        byDesign: 0,
        needInfo: 0,
        newCount: 0,
        triaged: 0,
        inProgress: 0,
        readyForQa: 0,
        closed: 0,
      };

      for (const row of byTriage) {
        if (row.featureId !== feature.id) continue;
        const count = row._count._all;
        stats.total += count;
        switch (row.triageClassification) {
          case "PENDING":
            stats.pendingTriage += count;
            break;
          case "BUG":
            stats.confirmedBugs += count;
            break;
          case "BY_DESIGN":
            stats.byDesign += count;
            break;
          case "NEED_INFO":
            stats.needInfo += count;
            break;
        }
      }

      for (const row of byStatus) {
        if (row.featureId !== feature.id) continue;
        const count = row._count._all;
        switch (row.workflowStatus) {
          case "NEW":
            stats.newCount += count;
            break;
          case "TRIAGED":
            stats.triaged += count;
            break;
          case "IN_PROGRESS":
            stats.inProgress += count;
            break;
          case "READY_FOR_QA":
            stats.readyForQa += count;
            break;
          case "CLOSED":
            stats.closed += count;
            break;
        }
      }

      stats.open = stats.total - stats.closed;
      return stats;
    });

    return NextResponse.json({ data });
  } catch (error) {
    console.error("GET /api/bugs/by-feature failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
