/**
 * Neon Realtime (server) — seals per-user live queries so the browser can
 * subscribe without being able to read or change the SQL.
 * Resolved lazily so `next build` works without NEON_REALTIME_SECRET.
 */
import { createRealtime, rawSql } from "@neon/realtime/server";
import type { NotificationLiveRow } from "./types";

let cached: ReturnType<typeof createRealtime> | undefined;
function getRealtime() {
  if (cached) return cached;
  const secret = process.env.NEON_REALTIME_SECRET;
  const databaseUrl = process.env.DATABASE_URL;
  if (!secret || !databaseUrl) {
    throw new Error("NEON_REALTIME_SECRET and DATABASE_URL must be set");
  }
  cached = createRealtime({
    secret,
    db: new URL(databaseUrl).pathname.slice(1),
  });
  return cached;
}

/** The user's latest 50 notifications — mirrors GET /api/notifications. */
export function sealNotificationsQuery(userId: number) {
  return getRealtime().seal({
    query: rawSql<NotificationLiveRow>(
      `SELECT "id", "isRead" FROM "Notification"
       WHERE "userId" = $1
       ORDER BY "id" DESC
       LIMIT 50`,
      [userId],
    ),
  });
}
