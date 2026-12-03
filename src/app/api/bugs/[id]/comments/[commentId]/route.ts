/**
 * DELETE /api/bugs/[id]/comments/[commentId] — comment author or ADMIN only.
 */
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { forbidden, notFound, requireUser } from "@/lib/auth";
import { canDeleteComment } from "@/lib/bug-rules";
import { parseId } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string; commentId: string }> },
) {
  try {
    const ctx = await requireUser();
    if ("response" in ctx) return ctx.response;

    const { id, commentId } = await params;
    const bugId = parseId(id);
    const commentIdNum = parseId(commentId);
    if (bugId === null || commentIdNum === null) return notFound("Comment not found");

    const comment = await db.comment.findUnique({ where: { id: commentIdNum } });
    if (!comment || comment.bugReportId !== bugId) return notFound("Comment not found");
    if (!canDeleteComment(ctx.user, comment)) {
      return forbidden("You can only delete your own comments");
    }

    await db.comment.delete({ where: { id: commentIdNum } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/bugs/[id]/comments/[commentId] failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
