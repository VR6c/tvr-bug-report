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

const BCRYPT_COST = 12;

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_COST);
}

/**
 * Hash compared against when the account doesn't exist, so "unknown email"
 * costs the same as "wrong password" and response time doesn't leak which
 * emails are registered.
 */
let dummyHash: Promise<string> | undefined;
export async function burnPasswordCheck(plain: string): Promise<void> {
  dummyHash ??= bcrypt.hash("bits-timing-equalizer", BCRYPT_COST);
  await bcrypt.compare(plain, await dummyHash);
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

/** Decode + verify a JWT into its claims, or null when invalid/expired. */
async function decodeSessionToken(
  token: string,
): Promise<{ user: SessionUser; issuedAt: number } | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret(), { algorithms: ["HS256"] });
    const id = Number(payload.sub);
    if (!id || !payload.role) return null;
    return {
      user: {
        id,
        email: String(payload.email ?? ""),
        fullName: String(payload.fullName ?? ""),
        role: payload.role as Role,
      },
      issuedAt: Number(payload.iat ?? 0),
    };
  } catch {
    return null;
  }
}

/** Decode + verify a JWT into a SessionUser, or null when invalid/expired. */
export async function verifySessionToken(token: string): Promise<SessionUser | null> {
  return (await decodeSessionToken(token))?.user ?? null;
}

/**
 * Per-instance cache of the live user record. Staleness window: 10s, and
 * `invalidateUserCache` evicts on admin edits made through this instance.
 * Without it every API call paid one extra database round trip (~260ms here).
 */
const USER_CACHE_TTL_MS = 10_000;
interface LiveUser {
  user: SessionUser | null;
  /** Unix seconds of the last password change, 0 when never changed. */
  passwordChangedAt: number;
  expiresAt: number;
}
const userCache = new Map<number, LiveUser>();

export function invalidateUserCache(id: number): void {
  userCache.delete(id);
}

async function loadLiveUser(id: number): Promise<LiveUser> {
  const now = Date.now();
  const hit = userCache.get(id);
  if (hit && hit.expiresAt > now) return hit;

  const record = await db.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      fullName: true,
      role: true,
      isActive: true,
      passwordChangedAt: true,
    },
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
  const entry: LiveUser = {
    user,
    passwordChangedAt: record?.passwordChangedAt
      ? Math.floor(record.passwordChangedAt.getTime() / 1000)
      : 0,
    expiresAt: now + USER_CACHE_TTL_MS,
  };
  if (userCache.size > 5_000) userCache.clear();
  userCache.set(id, entry);
  return entry;
}

/**
 * Read the session from the request cookie store.
 * The token only proves identity: role and active state come from the live
 * user record (cached briefly), so deactivations and role changes apply within
 * seconds, not at token expiry. Tokens issued before the user's last password
 * change are rejected.
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const claims = await decodeSessionToken(token);
  if (!claims) return null;
  const live = await loadLiveUser(claims.user.id);
  // A password change revokes every session issued before it.
  if (claims.issuedAt < live.passwordChangedAt) return null;
  return live.user;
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
