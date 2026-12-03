/**
 * PATCH /api/features/[id] — rename a feature and/or toggle its active flag (ADMIN only).
 * DELETE /api/features/[id] — remove an unused feature (ADMIN only).
 */
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { badRequest, notFound, requireRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

const updateFeatureSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Feature name must be at least 2 characters")
    .max(100, "Feature name must be at most 100 characters")
    .optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireRole(["ADMIN"]);
    if ("response" in ctx) return ctx.response;

    const { id } = await params;
    const featureId = Number(id);
    if (!Number.isInteger(featureId) || featureId <= 0) return notFound("Feature not found");

    let raw: unknown;
    try {
      raw = await request.json();
    } catch {
      return badRequest("Invalid JSON body");
    }
    const parsed = updateFeatureSchema.safeParse(raw);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Invalid request body");
    }
    const body = parsed.data;

    const feature = await db.feature.findUnique({ where: { id: featureId } });
    if (!feature) return notFound("Feature not found");

    // Case-insensitive duplicate check against every OTHER feature.
    if (body.name !== undefined && body.name.toLowerCase() !== feature.name.toLowerCase()) {
      const candidates = await db.feature.findMany({
        where: { name: { contains: body.name, mode: "insensitive" } },
      });
      const name = body.name;
      if (
        candidates.some(
          (candidate) =>
            candidate.id !== featureId && candidate.name.toLowerCase() === name.toLowerCase(),
        )
      ) {
        return NextResponse.json({ error: "Feature already exists" }, { status: 409 });
      }
    }

    const data: { name?: string; isActive?: boolean } = {};
    if (body.name !== undefined) data.name = body.name;
    if (body.isActive !== undefined) data.isActive = body.isActive;

    try {
      const updated = await db.feature.update({ where: { id: featureId }, data });
      return NextResponse.json({
        feature: { id: updated.id, name: updated.name, isActive: updated.isActive },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return NextResponse.json({ error: "Feature already exists" }, { status: 409 });
      }
      throw error;
    }
  } catch (error) {
    console.error("PATCH /api/features/[id] failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireRole(["ADMIN"]);
    if ("response" in ctx) return ctx.response;

    const { id } = await params;
    const featureId = Number(id);
    if (!Number.isInteger(featureId) || featureId <= 0) return notFound("Feature not found");

    const feature = await db.feature.findUnique({
      where: { id: featureId },
      select: { id: true, _count: { select: { bugReports: true } } },
    });
    if (!feature) return notFound("Feature not found");

    if (feature._count.bugReports > 0) {
      return NextResponse.json(
        {
          error: `Feature is used by ${feature._count.bugReports} bug report(s). Deactivate it instead.`,
        },
        { status: 409 },
      );
    }

    await db.feature.delete({ where: { id: featureId } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/features/[id] failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
