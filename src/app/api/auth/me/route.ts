/**
 * GET /api/auth/me — return the current session user or 401.
 */
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const ctx = await requireUser();
    if ("response" in ctx) return ctx.response;
    return NextResponse.json({ user: ctx.user });
  } catch (error) {
    console.error("GET /api/auth/me failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
