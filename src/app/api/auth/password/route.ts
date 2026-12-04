/**
 * POST /api/auth/password — change the signed-in user's own password.
 * Requires the current password, rate limited per user, and revokes every
 * other session by stamping `passwordChangedAt`. The caller gets a fresh
 * session cookie so they stay signed in.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  SESSION_COOKIE,
  badRequest,
  createSessionToken,
  hashPassword,
  invalidateUserCache,
  requireUser,
  serverError,
  sessionCookieOptions,
  verifyPassword,
} from "@/lib/auth";
import { passwordSchema } from "@/lib/password-policy";
import { clearRateLimit, consumeRateLimit, tooManyRequests } from "@/lib/rate-limit-db";

export const dynamic = "force-dynamic";

const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: passwordSchema,
});

export async function POST(request: Request) {
  try {
    const ctx = await requireUser();
    if ("response" in ctx) return ctx.response;

    let raw: unknown;
    try {
      raw = await request.json();
    } catch {
      return badRequest("Invalid JSON body");
    }
    const parsed = changePasswordSchema.safeParse(raw);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Invalid request body", 422);
    }
    const { currentPassword, newPassword } = parsed.data;

    // Counts every attempt so a stolen session can't be used to guess the current password.
    const limitKey = `password:user:${ctx.user.id}`;
    const limit = await consumeRateLimit(limitKey, MAX_ATTEMPTS, WINDOW_MS);
    if (!limit.allowed) {
      return tooManyRequests(limit.retryAfterSeconds, "Too many attempts. Try again later.");
    }

    const record = await db.user.findUnique({ where: { id: ctx.user.id } });
    if (!record || !record.isActive) return badRequest("Account not available", 403);

    if (!(await verifyPassword(currentPassword, record.passwordHash))) {
      return badRequest("Current password is incorrect", 403);
    }
    if (currentPassword === newPassword) {
      return badRequest("New password must be different from the current one", 422);
    }

    await db.user.update({
      where: { id: record.id },
      data: {
        passwordHash: await hashPassword(newPassword),
        passwordChangedAt: new Date(),
      },
    });
    invalidateUserCache(record.id);
    await clearRateLimit(limitKey);

    const token = await createSessionToken(ctx.user);
    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
    return res;
  } catch (error) {
    return serverError("POST /api/auth/password", error);
  }
}
