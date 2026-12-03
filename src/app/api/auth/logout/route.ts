/**
 * POST /api/auth/logout — clear the session cookie. Always responds 200.
 */
import { NextResponse } from "next/server";
import { SESSION_COOKIE, serverError, sessionCookieOptions } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions(), maxAge: 0 });
    return res;
  } catch (error) {
    return serverError("POST /api/auth/logout", error);
  }
}
