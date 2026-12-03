/**
 * GET  /api/users — ADMIN gets the full directory; everyone else gets the
 *                    active-user roster (for assignee pickers).
 * POST /api/users — create a user (ADMIN only).
 */
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { badRequest, requireRole, requireUser } from "@/lib/auth";
import { hashPassword } from "@/lib/auth";
import { ROLES } from "@/lib/types";
import type { Role, UserDTO } from "@/lib/types";
import type { User } from "@prisma/client";

export const dynamic = "force-dynamic";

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

export async function GET() {
  try {
    const ctx = await requireUser();
    if ("response" in ctx) return ctx.response;

    if (ctx.user.role === "ADMIN") {
      const users = await db.user.findMany({ orderBy: { fullName: "asc" } });
      return NextResponse.json({ data: users.map(toUserDTO) });
    }

    const users = await db.user.findMany({
      where: { isActive: true },
      orderBy: { fullName: "asc" },
    });
    return NextResponse.json({
      data: users.map((user) => ({
        id: user.id,
        fullName: user.fullName,
        role: user.role,
      })),
    });
  } catch (error) {
    console.error("GET /api/users failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

const createUserSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(100, "Full name must be at most 100 characters"),
  email: z.email("A valid email is required").max(150, "Email must be at most 150 characters"),
  password: z.string().min(8, "Password must be at least 8 characters"),
  role: z.enum(ROLES),
});

export async function POST(request: Request) {
  try {
    const ctx = await requireRole(["ADMIN"]);
    if ("response" in ctx) return ctx.response;

    let raw: unknown;
    try {
      raw = await request.json();
    } catch {
      return badRequest("Invalid JSON body");
    }
    const parsed = createUserSchema.safeParse(raw);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Invalid request body");
    }
    const body = parsed.data;

    // Normalize like the login route so lookups stay consistent.
    const email = body.email.trim().toLowerCase();
    const existing = await db.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json({ error: "A user with this email already exists" }, { status: 409 });
    }

    const passwordHash = await hashPassword(body.password);
    try {
      const user = await db.user.create({
        data: {
          fullName: body.fullName,
          email,
          passwordHash,
          role: body.role,
        },
      });
      return NextResponse.json({ user: toUserDTO(user) }, { status: 201 });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return NextResponse.json(
          { error: "A user with this email already exists" },
          { status: 409 },
        );
      }
      throw error;
    }
  } catch (error) {
    console.error("POST /api/users failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
