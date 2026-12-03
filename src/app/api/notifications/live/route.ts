/**
 * GET /api/notifications/live — a sealed Neon Realtime query for the session
 * user's notifications. Also used to renew the short-lived (60s) capability.
 */
import { NextResponse } from "next/server";
import { requireUser, serverError } from "@/lib/auth";
import { sealNotificationsQuery } from "@/lib/realtime";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const ctx = await requireUser();
    if ("response" in ctx) return ctx.response;

    const sealed = await sealNotificationsQuery(ctx.user.id);
    return NextResponse.json(sealed, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return serverError("GET /api/notifications/live", error);
  }
}
