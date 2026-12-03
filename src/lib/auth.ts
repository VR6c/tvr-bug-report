/**
 * BITS authentication — JWT session tokens in an httpOnly cookie.
 * Verified inside every API route via `getSessionUser()` / `requireUser()`.
 */
import { SignJWT, jwtVerify } from "jose";
import * as bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { db } from "./db";
import type { Role, SessionUser } from "./types";

export const SESSION_COOKIE = "bits_session";
const SESSION_DAYS = 7;

const DEV_SECRET = "bits-dev-only-secret-not-for-production";

/**
 * Resolved lazily so `next build` can import this module without the secret.
 * Production refuses to sign or verify tokens unless a real secret is set.
 */
let cachedSecret: Uint8Array | undefined;
function getSecret(): Uint8Array {
  if (cachedSecret) return cachedSecret;
  const configured = process.env.BITS_JWT_SECRET;
  if (!configured && process.env.NODE_ENV === "production") {
    throw new Error("BITS_JWT_SECRET must be set in production");
  }
  if (configured && configured.length < 32 && process.env.NODE_ENV === "production") {
    throw new Error("BITS_JWT_SECRET must be at least 32 characters");
  }
  cachedSecret = new TextEncoder().encode(configured ?? DEV_SECRET);
  return cachedSecret;
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export async function createSessionToken(user: SessionUser): Promise<string> {
  return new SignJWT({
    email: user.email,
    fullName: user.fullName,
    role: user.role,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(user.id))
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(getSecret());
}

export function sessionCookieOptions() {
  return {
    httpOnly: true as const,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  };
}

/** Decode + verify a JWT into a SessionUser, or null when invalid/expired. */
export async function verifySessionToken(token: string): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret(), { algorithms: ["HS256"] });
    const id = Number(payload.sub);
    if (!id || !payload.role) return null;
    return {
      id,
      email: String(payload.email ?? ""),
      fullName: String(payload.fullName ?? ""),
      role: payload.role as Role,
    };
  } catch {
    return null;
  }
}

/**
 * Per-instance cache of the live user record. Staleness window: 10s, and
 * `invalidateUserCache` evicts on admin edits made through this instance.
 * Without it every API call paid one extra database round trip (~260ms here).
 */
const USER_CACHE_TTL_MS = 10_000;
const userCache = new Map<number, { user: SessionUser | null; expiresAt: number }>();

export function invalidateUserCache(id: number): void {
  userCache.delete(id);
}

async function loadLiveUser(id: number): Promise<SessionUser | null> {
  const now = Date.now();
  const hit = userCache.get(id);
  if (hit && hit.expiresAt > now) return hit.user;

  const record = await db.user.findUnique({
    where: { id },
    select: { id: true, email: true, fullName: true, role: true, isActive: true },
  });
  const user =
    record && record.isActive
      ? {
          id: record.id,
          email: record.email,
          fullName: record.fullName,
          role: record.role as Role,
        }
      : null;
  if (userCache.size > 5_000) userCache.clear();
  userCache.set(id, { user, expiresAt: now + USER_CACHE_TTL_MS });
  return user;
}

/**
 * Read the session from the request cookie store.
 * The token only proves identity: role and active state come from the live
 * user record (cached briefly), so deactivations and role changes apply within
 * seconds, not at token expiry.
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const claims = await verifySessionToken(token);
  if (!claims) return null;
  return loadLiveUser(claims.id);
}

export type AuthContext =
  | { user: SessionUser }
  | { response: Response };

/** 401 JSON helper. */
export function unauthorized(message = "Authentication required"): Response {
  return Response.json({ error: message }, { status: 401 });
}

/** 403 JSON helper. */
export function forbidden(message = "You do not have permission to perform this action"): Response {
  return Response.json({ error: message }, { status: 403 });
}

/** 404 JSON helper. */
export function notFound(message = "Resource not found"): Response {
  return Response.json({ error: message }, { status: 404 });
}

/** 400/422 JSON helper. */
export function badRequest(message: string, status = 400): Response {
  return Response.json({ error: message }, { status });
}

/** Log an unexpected failure and return the generic 500 JSON response. */
export function serverError(label: string, error: unknown): Response {
  console.error(`${label} failed:`, error);
  return Response.json({ error: "Internal server error" }, { status: 500 });
}

/** Ensure a session exists; otherwise produce the 401 response. */
export async function requireUser(): Promise<AuthContext> {
  const user = await getSessionUser();
  if (!user) return { response: unauthorized() };
  return { user };
}

/** Ensure session + one of the allowed roles. */
export async function requireRole(
  roles: Role[],
): Promise<AuthContext> {
  const ctx = await requireUser();
  if ("response" in ctx) return ctx;
  if (!roles.includes(ctx.user.role)) {
    return { response: forbidden() };
  }
  return ctx;
}
