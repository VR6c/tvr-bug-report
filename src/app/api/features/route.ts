/**
 * GET  /api/features — list all features (any authenticated user).
 * POST /api/features — create a feature (ADMIN only).
 */
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { badRequest, requireRole, requireUser } from "@/lib/auth";
import type { FeatureDTO } from "@/lib/types";

export const dynamic = "force-dynamic";

const createFeatureSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Feature name must be at least 2 characters")
    .max(100, "Feature name must be at most 100 characters"),
});

export async function GET() {
  try {
    const ctx = await requireUser();
    if ("response" in ctx) return ctx.response;

    const features = await db.feature.findMany({ orderBy: { name: "asc" } });
    const data: FeatureDTO[] = features.map((feature) => ({
      id: feature.id,
      name: feature.name,
      isActive: feature.isActive,
    }));
    return NextResponse.json({ data });
  } catch (error) {
    console.error("GET /api/features failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole(["ADMIN"]);
    if ("response" in ctx) return ctx.response;

    let raw: unknown;
    try {
      raw = await request.json();
    } catch {
      return badRequest("Invalid JSON body");
    }
    const parsed = createFeatureSchema.safeParse(raw);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Invalid request body");
    }
    const name = parsed.data.name;

    // Case-insensitive duplicate check.
    const candidates = await db.feature.findMany({
      where: { name: { contains: name, mode: "insensitive" } },
    });
    if (candidates.some((feature) => feature.name.toLowerCase() === name.toLowerCase())) {
      return NextResponse.json({ error: "Feature already exists" }, { status: 409 });
    }

    try {
      const feature = await db.feature.create({ data: { name } });
      return NextResponse.json(
        { feature: { id: feature.id, name: feature.name, isActive: feature.isActive } },
        { status: 201 },
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return NextResponse.json({ error: "Feature already exists" }, { status: 409 });
      }
      throw error;
    }
  } catch (error) {
    console.error("POST /api/features failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
