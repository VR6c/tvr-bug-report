/**
 * GET /api/notifications — the session user's latest 50 notifications
 * plus their unread count.
 */
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { serializeNotification } from "@/lib/bug-serializer";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const ctx = await requireUser();
    if ("response" in ctx) return ctx.response;
    const userId = ctx.user.id;

    const [rows, unreadCount] = await Promise.all([
      db.notification.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
      db.notification.count({ where: { userId, isRead: false } }),
    ]);

    return NextResponse.json({ data: rows.map(serializeNotification), unreadCount });
  } catch (error) {
    console.error("GET /api/notifications failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
