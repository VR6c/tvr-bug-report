/**
 * GET  /api/bugs/[id]/comments — the ticket's comments, oldest first.
 * POST /api/bugs/[id]/comments — add a comment (any signed-in user) and
 *                                notify the reporter and assignee.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { badRequest, notFound, requireUser } from "@/lib/auth";
import { commentRecipients } from "@/lib/bug-rules";
import { serializeComment } from "@/lib/bug-serializer";
import { COMMENT_MAX_LENGTH } from "@/lib/types";
import { parseId } from "@/lib/utils";

export const dynamic = "force-dynamic";

const commentSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, "Comment cannot be empty")
    .max(COMMENT_MAX_LENGTH, `Comment must be at most ${COMMENT_MAX_LENGTH} characters`),
});

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireUser();
    if ("response" in ctx) return ctx.response;

    const bugId = parseId((await params).id);
    if (bugId === null) return notFound("Bug report not found");

    const bug = await db.bugReport.findUnique({ where: { id: bugId }, select: { id: true } });
    if (!bug) return notFound("Bug report not found");

    const comments = await db.comment.findMany({
      where: { bugReportId: bugId },
      orderBy: { id: "asc" },
      take: 500,
      include: { author: true },
    });
    return NextResponse.json({ data: comments.map(serializeComment) });
  } catch (error) {
    console.error("GET /api/bugs/[id]/comments failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireUser();
    if ("response" in ctx) return ctx.response;
    const user = ctx.user;

    const bugId = parseId((await params).id);
    if (bugId === null) return notFound("Bug report not found");

    let raw: unknown;
    try {
      raw = await request.json();
    } catch {
      return badRequest("Invalid JSON body");
    }
    const parsed = commentSchema.safeParse(raw);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message ?? "Invalid request body");
    }

    const bug = await db.bugReport.findUnique({
      where: { id: bugId },
      select: { id: true, reporterId: true, assigneeId: true },
    });
    if (!bug) return notFound("Bug report not found");

    const message = `${user.fullName} commented on ticket #${bugId}: "${parsed.data.body.slice(0, 80)}"`;
    const comment = await db.$transaction(async (tx) => {
      const row = await tx.comment.create({
        data: { bugReportId: bugId, authorId: user.id, body: parsed.data.body },
        include: { author: true },
      });
      const recipients = commentRecipients(bug, user.id);
      if (recipients.length > 0) {
        await tx.notification.createMany({
          data: recipients.map((userId) => ({
            userId,
            bugReportId: bugId,
            type: "COMMENT",
            message,
          })),
        });
      }
      return row;
    });

    return NextResponse.json({ comment: serializeComment(comment) }, { status: 201 });
  } catch (error) {
    console.error("POST /api/bugs/[id]/comments failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
