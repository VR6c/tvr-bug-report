/**
 * POST /api/auth/login — verify credentials and issue the session cookie.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  SESSION_COOKIE,
  createSessionToken,
  forbidden,
  sessionCookieOptions,
  unauthorized,
  verifyPassword,
} from "@/lib/auth";
import { checkRateLimit, resetRateLimit } from "@/lib/rate-limit";
import type { Role } from "@/lib/types";

export const dynamic = "force-dynamic";

const MAX_ATTEMPTS = 8;
const WINDOW_MS = 15 * 60 * 1000;

function clientIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

const loginSchema = z.object({
  email: z.email("A valid email is required"),
  password: z.string().min(1, "Password is required"),
});

export async function POST(request: Request) {
  try {
    let raw: unknown;
    try {
      raw = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = loginSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid request body" },
        { status: 400 },
      );
    }

    const email = parsed.data.email.trim().toLowerCase();

    const ipKey = `login:ip:${clientIp(request)}`;
    const emailKey = `login:email:${email}`;
    const ipLimit = checkRateLimit(ipKey, MAX_ATTEMPTS * 3, WINDOW_MS);
    const emailLimit = checkRateLimit(emailKey, MAX_ATTEMPTS, WINDOW_MS);
    if (!ipLimit.allowed || !emailLimit.allowed) {
      const retryAfter = Math.max(ipLimit.retryAfterSeconds, emailLimit.retryAfterSeconds);
      return NextResponse.json(
        { error: "Too many sign-in attempts. Try again later." },
        { status: 429, headers: { "Retry-After": String(retryAfter) } },
      );
    }

    const user = await db.user.findUnique({ where: { email } });
    if (!user) return unauthorized("Invalid email or password");

    const passwordOk = await verifyPassword(parsed.data.password, user.passwordHash);
    if (!passwordOk) return unauthorized("Invalid email or password");

    if (!user.isActive) {
      return forbidden("Account is deactivated. Contact your administrator.");
    }

    resetRateLimit(emailKey);

    const sessionUser = {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      role: user.role as Role,
    };
    const token = await createSessionToken(sessionUser);

    const res = NextResponse.json({
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
      },
    });
    res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
    return res;
  } catch (error) {
    console.error("POST /api/auth/login failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
