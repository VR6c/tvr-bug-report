/**
 * PATCH /api/users/[id] — edit fullName / role / isActive (ADMIN only).
 * DELETE /api/users/[id] — remove a user with no history (ADMIN only).
 * Includes self-protection: admins cannot change their own role or
 * deactivate their own account.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { badRequest, invalidateUserCache, notFound, requireRole } from "@/lib/auth";
import { ROLES } from "@/lib/types";
import type { Role, UserDTO } from "@/lib/types";
import type { User } from "@prisma/client";

export const dynamic = "force-dynamic";

const updateUserSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(100, "Full name must be at most 100 characters")
    .optional(),
  role: z.enum(ROLES).optional(),
  isActive: z.boolean().optional(),
});

function toUserDTO(user: User): UserDTO {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    role: user.role as Role,
    isActive: user.isActive,
    createdAt: user.createdAt.toISOString(),
  };
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireRole(["ADMIN"]);
    if ("response" in ctx) return ctx.response;

    const { id } = await params;
    const targetId = Number(id);
    if (!Number.isInteger(targetId) || targetId <= 0) return notFound("User not found");

    let raw: unknown;
    try {
      raw = await request.json();
    } catch {
      return badRequest("Invalid JSON body");
    }
    const parsed = updateUserSchema.safeParse(raw);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Invalid request body");
    }
    const body = parsed.data;

    const target = await db.user.findUnique({ where: { id: targetId } });
    if (!target) return notFound("User not found");

    // Self-protection: no role self-promotion/demotion and no self-deactivation.
    const roleChanges = body.role !== undefined && body.role !== target.role;
    if (targetId === ctx.user.id && (roleChanges || body.isActive === false)) {
      return badRequest("You cannot change your own role or deactivate your own account", 422);
    }

    const data: { fullName?: string; role?: string; isActive?: boolean } = {};
    if (body.fullName !== undefined) data.fullName = body.fullName;
    if (body.role !== undefined) data.role = body.role;
    if (body.isActive !== undefined) data.isActive = body.isActive;

    const updated = await db.user.update({ where: { id: targetId }, data });
    invalidateUserCache(targetId);
    return NextResponse.json({ user: toUserDTO(updated) });
  } catch (error) {
    console.error("PATCH /api/users/[id] failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireRole(["ADMIN"]);
    if ("response" in ctx) return ctx.response;

    const { id } = await params;
    const targetId = Number(id);
    if (!Number.isInteger(targetId) || targetId <= 0) return notFound("User not found");

    if (targetId === ctx.user.id) {
      return badRequest("You cannot delete your own account", 422);
    }

    const target = await db.user.findUnique({
      where: { id: targetId },
      select: {
        id: true,
        _count: {
          select: { reportedBugs: true, assignedBugs: true, auditLogs: true },
        },
      },
    });
    if (!target) return notFound("User not found");

    const { reportedBugs, assignedBugs, auditLogs } = target._count;
    if (reportedBugs + assignedBugs + auditLogs > 0) {
      return NextResponse.json(
        { error: "User has bug history and cannot be deleted. Deactivate the account instead." },
        { status: 409 },
      );
    }

    await db.$transaction([
      db.notification.deleteMany({ where: { userId: targetId } }),
      db.user.delete({ where: { id: targetId } }),
    ]);
    invalidateUserCache(targetId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/users/[id] failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
