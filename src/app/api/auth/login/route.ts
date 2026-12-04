/**
 * POST /api/auth/login — verify credentials and issue the session cookie.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { SESSION_COOKIE, burnPasswordCheck, createSessionToken, forbidden, serverError, sessionCookieOptions, unauthorized, verifyPassword } from "@/lib/auth";
import { clearRateLimit, clientIp, consumeRateLimit, tooManyRequests } from "@/lib/rate-limit-db";
import type { Role } from "@/lib/types";

export const dynamic = "force-dynamic";

// Attempts per window. The strict cap is per (IP, email) pair so a stranger
// can't lock a user out from elsewhere; the wider IP and email caps still stop
// password spraying and distributed guessing against one account.
const PAIR_MAX_ATTEMPTS = 8;
const IP_MAX_ATTEMPTS = 30;
const EMAIL_MAX_ATTEMPTS = 40;
const WINDOW_MS = 15 * 60 * 1000;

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

    const ip = clientIp(request);
    const pairKey = `login:pair:${ip}:${email}`;
    const [ipLimit, emailLimit, pairLimit] = await Promise.all([
      consumeRateLimit(`login:ip:${ip}`, IP_MAX_ATTEMPTS, WINDOW_MS),
      consumeRateLimit(`login:email:${email}`, EMAIL_MAX_ATTEMPTS, WINDOW_MS),
      consumeRateLimit(pairKey, PAIR_MAX_ATTEMPTS, WINDOW_MS),
    ]);
    if (!ipLimit.allowed || !emailLimit.allowed || !pairLimit.allowed) {
      const retryAfter = Math.max(
        ...[ipLimit, emailLimit, pairLimit].filter((l) => !l.allowed).map((l) => l.retryAfterSeconds),
      );
      return tooManyRequests(retryAfter, "Too many sign-in attempts. Try again later.");
    }

    const user = await db.user.findUnique({ where: { email } });
    if (!user) {
      await burnPasswordCheck(parsed.data.password);
      return unauthorized("Invalid email or password");
    }

    const passwordOk = await verifyPassword(parsed.data.password, user.passwordHash);
    if (!passwordOk) return unauthorized("Invalid email or password");

    if (!user.isActive) {
      return forbidden("Account is deactivated. Contact your administrator.");
    }

    await clearRateLimit(pairKey);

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
    return serverError("POST /api/auth/login", error);
  }
}
