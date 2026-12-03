"use client";

/**
 * BITS — ticket discussion: comment list plus a box to post a new one.
 * Any signed-in user can comment (also on closed tickets).
 */
import { useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { MentionTextarea, type MentionCandidate } from "@/components/bits/mention-textarea";
import { RoleBadge } from "@/components/bits/badges";
import { useAddComment, useComments, useDeleteComment, useUsers } from "@/lib/queries";
import { canDeleteComment } from "@/lib/bug-rules";
import { formatICTSeconds } from "@/lib/ict";
import { pruneMentions, splitMentions } from "@/lib/mentions";
import { COMMENT_MAX_LENGTH, type SessionUser } from "@/lib/types";
import { Trash2 } from "lucide-react";

export function CommentsCard({ bugId, user }: { bugId: number; user: SessionUser | null }) {
  const comments = useComments(bugId);
  const addComment = useAddComment(bugId);
  const deleteComment = useDeleteComment(bugId);
  const users = useUsers();
  const [draft, setDraft] = useState("");
  const [picked, setPicked] = useState<MentionCandidate[]>([]);

  const candidates: MentionCandidate[] = (users.data?.data ?? [])
    .filter((u) => u.id !== user?.id)
    .map((u) => ({ id: u.id, fullName: u.fullName, role: u.role }));

  const items = comments.data?.data ?? [];
  const trimmed = draft.trim();

  function submit() {
    if (!trimmed) return;
    const mentionedUserIds = pruneMentions(trimmed, picked).map((u) => u.id);
    addComment.mutate(
      { body: trimmed, mentionedUserIds },
      {
        onSuccess: () => {
          setDraft("");
          setPicked([]);
        },
      },
    );
  }

  return (
    <Card className="gap-3 p-4">
      <CardHeader className="px-0">
        <CardTitle className="text-sm">Comments ({items.length})</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 px-0">
        {comments.isLoading ? (
          <Skeleton className="h-12 w-full" />
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">No comments yet</p>
        ) : (
          <ul className="divide-y">
            {items.map((c) => (
              <li key={c.id} className="space-y-1 py-2 text-sm">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-medium">{c.author.fullName}</span>
                  <RoleBadge role={c.author.role} className="text-[10px]" />
                  <span className="ml-auto font-mono text-xs text-muted-foreground">
                    {formatICTSeconds(c.createdAt)}
                  </span>
                  {user && canDeleteComment(user, { authorId: c.author.id }) && (
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7"
                          aria-label="Delete comment"
                          disabled={deleteComment.isPending}
                        >
                          <Trash2 className="size-3.5" aria-hidden />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Delete this comment?</AlertDialogTitle>
                          <AlertDialogDescription>
                            This cannot be undone.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            className="bg-destructive text-white hover:bg-destructive/90"
                            onClick={() => deleteComment.mutate(c.id)}
                          >
                            Delete
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}
                </div>
                <p className="whitespace-pre-line break-words">
                  {splitMentions(c.body, c.mentions).map((seg, i) =>
                    seg.mention ? (
                      <span
                        key={i}
                        className="rounded bg-info-soft px-1 font-medium text-info-soft-foreground"
                      >
                        {seg.text}
                      </span>
                    ) : (
                      seg.text
                    ),
                  )}
                </p>
              </li>
            ))}
          </ul>
        )}

        {user && (
          <div className="space-y-2">
            <MentionTextarea
              rows={3}
              value={draft}
              picked={picked}
              candidates={candidates}
              maxLength={COMMENT_MAX_LENGTH}
              onChange={(value, nextPicked) => {
                setDraft(value);
                setPicked(nextPicked);
              }}
              placeholder="Write a comment… type @ to mention someone"
              aria-label="Comment"
              disabled={addComment.isPending}
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground tabular-nums">
                {draft.length}/{COMMENT_MAX_LENGTH}
              </span>
              <Button
                size="sm"
                className="h-9"
                disabled={!trimmed || addComment.isPending}
                onClick={submit}
              >
                Post comment
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
