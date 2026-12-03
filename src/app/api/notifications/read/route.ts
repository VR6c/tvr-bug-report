/**
 * POST /api/notifications/read — mark all of the session user's
 * unread notifications as read.
 */
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireUser, serverError } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const ctx = await requireUser();
    if ("response" in ctx) return ctx.response;

    await db.notification.updateMany({
      where: { userId: ctx.user.id, isRead: false },
      data: { isRead: true },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return serverError("POST /api/notifications/read", error);
  }
}
