/**
 * Shared rate limiter backed by Postgres, so limits hold across serverless
 * instances and cold starts. One atomic upsert per check. If the database is
 * unreachable (or the table is not pushed yet) it falls back to the per-instance
 * in-memory limiter instead of failing requests.
 */
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { checkRateLimit, resetRateLimit, type RateLimitResult } from "./rate-limit";

const PRUNE_PROBABILITY = 0.01;
let warnedFallback = false;

export async function consumeRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): Promise<RateLimitResult> {
  try {
    const windowSeconds = windowMs / 1000;
    const rows = await db.$queryRaw<{ count: number; retryAfter: number }[]>(Prisma.sql`
      INSERT INTO "RateLimit" ("key", "count", "resetAt")
      VALUES (${key}, 1, now() + make_interval(secs => ${windowSeconds}::double precision))
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN "RateLimit"."resetAt" <= now() THEN 1 ELSE "RateLimit"."count" + 1 END,
        "resetAt" = CASE WHEN "RateLimit"."resetAt" <= now() THEN EXCLUDED."resetAt" ELSE "RateLimit"."resetAt" END
      RETURNING "count", CEIL(EXTRACT(EPOCH FROM ("resetAt" - now())))::int AS "retryAfter"
    `);
    const row = rows[0];
    if (Math.random() < PRUNE_PROBABILITY) {
      void db.$executeRaw`DELETE FROM "RateLimit" WHERE "resetAt" <= now()`.catch(() => {});
    }
    return {
      allowed: row.count <= limit,
      retryAfterSeconds: Math.max(Number(row.retryAfter), 1),
    };
  } catch (error) {
    if (!warnedFallback) {
      warnedFallback = true;
      console.error("Shared rate limiter unavailable, using in-memory fallback:", error);
    }
    return checkRateLimit(key, limit, windowMs);
  }
}

export async function clearRateLimit(key: string): Promise<void> {
  resetRateLimit(key);
  try {
    await db.$executeRaw`DELETE FROM "RateLimit" WHERE "key" = ${key}`;
  } catch {
    // Best effort: the window expires on its own.
  }
}

/** 429 JSON response with a Retry-After header. */
export function tooManyRequests(retryAfterSeconds: number, message = "Too many requests. Try again later."): Response {
  return Response.json(
    { error: message },
    { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } },
  );
}

/** Per-user limiter for authenticated routes. Returns a 429 response, or null when allowed. */
export async function limitUser(
  scope: string,
  userId: number,
  limit: number,
  windowMs: number,
): Promise<Response | null> {
  const result = await consumeRateLimit(`${scope}:user:${userId}`, limit, windowMs);
  return result.allowed ? null : tooManyRequests(result.retryAfterSeconds);
}

/**
 * Best-effort client IP. Prefers headers the platform sets itself; the first
 * x-forwarded-for hop is client-appendable off-platform, so it is the last resort.
 */
export function clientIp(request: Request): string {
  const h = request.headers;
  return (
    h.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    h.get("x-real-ip")?.trim() ||
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}
