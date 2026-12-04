/**
 * GET  /api/bugs/[id]/comments — the ticket's comments, oldest first.
 * POST /api/bugs/[id]/comments — add a comment (any signed-in user) and
 *                                notify the reporter, assignee, @mentioned users and the replied-to author.
 *                                Pass parentId to reply; replies to a reply attach to the top-level comment.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { badRequest, notFound, requireUser, serverError } from "@/lib/auth";
import { commentNotificationTargets, MAX_MENTIONS, validMentionIds } from "@/lib/bug-rules";
import { serializeComment } from "@/lib/bug-serializer";
import { COMMENT_MAX_LENGTH } from "@/lib/types";
import { commentAttachmentUrlsSchema, hasCommentContent } from "@/lib/attachments";
import { parseId } from "@/lib/utils";
import { limitUser } from "@/lib/rate-limit-db";

export const dynamic = "force-dynamic";

const commentSchema = z
  .object({
    // May be empty when the comment carries attachments.
    body: z
      .string()
      .trim()
      .max(COMMENT_MAX_LENGTH, `Comment must be at most ${COMMENT_MAX_LENGTH} characters`)
      .default(""),
    // Ids picked in the @ picker; the server re-checks them against the body.
    mentionedUserIds: z.array(z.number().int().positive()).max(50).default([]),
    // URLs returned by POST /api/upload; the schema only accepts that exact shape.
    attachmentUrls: commentAttachmentUrlsSchema.default([]),
    parentId: z.number().int().positive().optional(),
  })
  .refine((c) => hasCommentContent(c.body, c.attachmentUrls), {
    message: "Comment cannot be empty",
    path: ["body"],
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
    const mentionIds = [...new Set(comments.flatMap((c) => c.mentionedUserIds))];
    const mentioned =
      mentionIds.length > 0
        ? await db.user.findMany({
            where: { id: { in: mentionIds } },
            select: { id: true, fullName: true },
          })
        : [];
    const usersById = new Map(mentioned.map((u) => [u.id, u]));
    return NextResponse.json({ data: comments.map((c) => serializeComment(c, usersById)) });
  } catch (error) {
    return serverError("GET /api/bugs/[id]/comments", error);
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireUser();
    if ("response" in ctx) return ctx.response;
    const limited = await limitUser("comment", ctx.user.id, 30, 60_000);
    if (limited) return limited;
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

    let parentId: number | null = null;
    let parentAuthorId: number | null = null;
    if (parsed.data.parentId !== undefined) {
      const parent = await db.comment.findUnique({
        where: { id: parsed.data.parentId },
        select: { id: true, bugReportId: true, parentId: true, authorId: true },
      });
      if (!parent || parent.bugReportId !== bugId) return notFound("Comment not found");
      parentId = parent.parentId ?? parent.id;
      parentAuthorId = parent.authorId;
    }

    const { body, mentionedUserIds } = parsed.data;
    const attachmentUrls = [...new Set(parsed.data.attachmentUrls)];
    const candidates =
      mentionedUserIds.length > 0
        ? await db.user.findMany({
            where: { id: { in: mentionedUserIds }, isActive: true },
            select: { id: true, fullName: true },
          })
        : [];
    const mentionIds = validMentionIds(body, mentionedUserIds, candidates, user.id).slice(
      0,
      MAX_MENTIONS,
    );
    const targets = commentNotificationTargets(bug, user.id, mentionIds, parentAuthorId);

    const excerpt = body.slice(0, 80);
    const comment = await db.$transaction(async (tx) => {
      const row = await tx.comment.create({
        data: {
          bugReportId: bugId,
          parentId,
          authorId: user.id,
          body,
          mentionedUserIds: mentionIds,
          attachmentUrls: JSON.stringify(attachmentUrls),
        },
        include: { author: true },
      });
      const notifications = [
        ...targets.comment.map((userId) => ({
          userId,
          bugReportId: bugId,
          type: "COMMENT",
          message: body
            ? `${user.fullName} commented on ticket #${bugId}: "${excerpt}"`
            : `${user.fullName} attached ${attachmentUrls.length} file(s) to ticket #${bugId}`,
        })),
        ...targets.reply.map((userId) => ({
          userId,
          bugReportId: bugId,
          type: "REPLY",
          message: body
            ? `${user.fullName} replied to your comment on ticket #${bugId}: "${excerpt}"`
            : `${user.fullName} replied to your comment on ticket #${bugId} with ${attachmentUrls.length} file(s)`,
        })),
        ...targets.mention.map((userId) => ({
          userId,
          bugReportId: bugId,
          type: "MENTION",
          message: `${user.fullName} mentioned you on ticket #${bugId}: "${excerpt}"`,
        })),
      ];
      if (notifications.length > 0) {
        await tx.notification.createMany({ data: notifications });
      }
      return row;
    });

    const usersById = new Map(candidates.map((u) => [u.id, u]));
    return NextResponse.json({ comment: serializeComment(comment, usersById) }, { status: 201 });
  } catch (error) {
    return serverError("POST /api/bugs/[id]/comments", error);
  }
}
