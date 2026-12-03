"use client";

/**
 * BITS — ticket discussion: comment list with threaded replies plus a box to post a new one.
 * Replies nest under their top-level comment (one level deep, like Facebook).
 * Any signed-in user can comment (also on closed tickets).
 */
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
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
import { AttachmentPreview } from "@/components/bits/attachment-preview";
import { api } from "@/lib/api-client";
import {
  COMMENT_MAX_ATTACHMENTS,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_LABEL,
  UPLOAD_ACCEPT,
  isAllowedUploadExtension,
  extensionOf,
} from "@/lib/attachments";
import { useAddComment, useComments, useDeleteComment, useUsers } from "@/lib/queries";
import { canDeleteComment } from "@/lib/bug-rules";
import { formatICTSeconds } from "@/lib/ict";
import { pruneMentions, splitMentions } from "@/lib/mentions";
import { COMMENT_MAX_LENGTH, type CommentDTO, type SessionUser } from "@/lib/types";
import { Paperclip, Reply, Trash2, X } from "lucide-react";

interface ComposerProps {
  bugId: number;
  user: SessionUser;
  parentId?: number;
  /** Author to @mention up front when replying. */
  replyTo?: CommentDTO["author"];
  placeholder?: string;
  autoFocus?: boolean;
  onPosted?: () => void;
  onCancel?: () => void;
}

function CommentComposer({
  bugId,
  user,
  parentId,
  replyTo,
  placeholder = "Write a comment… type @ to mention someone",
  autoFocus,
  onPosted,
  onCancel,
}: ComposerProps) {
  const addComment = useAddComment(bugId);
  const users = useUsers();
  const mention = replyTo && replyTo.id !== user.id ? replyTo : null;
  const [draft, setDraft] = useState(mention ? `@${mention.fullName} ` : "");
  const [picked, setPicked] = useState<MentionCandidate[]>(
    mention ? [{ id: mention.id, fullName: mention.fullName, role: mention.role }] : [],
  );
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!autoFocus) return;
    const el = box.current?.querySelector("textarea");
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, [autoFocus]);

  const candidates: MentionCandidate[] = (users.data?.data ?? [])
    .filter((u) => u.id !== user.id)
    .map((u) => ({ id: u.id, fullName: u.fullName, role: u.role }));

  const [attachments, setAttachments] = useState<{ url: string; name: string }[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const trimmed = draft.trim();
  // A reply that is only the auto-inserted @mention is not a comment.
  const onlyMention = !!mention && trimmed === `@${mention.fullName}`;
  const canPost =
    ((!!trimmed && !onlyMention) || attachments.length > 0) && !uploading && !addComment.isPending;

  async function addFiles(files: File[]) {
    if (files.length === 0) return;
    let room = COMMENT_MAX_ATTACHMENTS - attachments.length;
    setUploading(true);
    for (const file of files) {
      if (room <= 0) {
        toast.error(`A comment can have at most ${COMMENT_MAX_ATTACHMENTS} attachments.`);
        break;
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        toast.error(`${file.name} exceeds the ${MAX_UPLOAD_LABEL} limit and was not uploaded.`);
        continue;
      }
      if (!isAllowedUploadExtension(extensionOf(file.name))) {
        toast.error(`${file.name} is not a supported file type.`);
        continue;
      }
      const id = toast.loading(`Uploading ${file.name}...`);
      try {
        const res = await api.uploadFile(file);
        setAttachments((prev) => [...prev, { url: res.url, name: file.name }]);
        room -= 1;
        toast.success(`${file.name} uploaded`, { id });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Upload failed", { id });
      }
    }
    setUploading(false);
  }

  function submit() {
    if (!canPost) return;
    const mentionedUserIds = pruneMentions(trimmed, picked).map((u) => u.id);
    addComment.mutate(
      {
        body: trimmed,
        mentionedUserIds,
        attachmentUrls: attachments.map((a) => a.url),
        parentId,
      },
      {
        onSuccess: () => {
          setDraft("");
          setPicked([]);
          setAttachments([]);
          onPosted?.();
        },
      },
    );
  }

  return (
    <div ref={box} className="space-y-2">
      <MentionTextarea
        rows={3}
        value={draft}
        picked={picked}
        candidates={candidates}
        loading={users.isLoading}
        maxLength={COMMENT_MAX_LENGTH}
        onChange={(value, nextPicked) => {
          setDraft(value);
          setPicked(nextPicked);
        }}
        placeholder={placeholder}
        aria-label="Comment"
        disabled={addComment.isPending}
        onPaste={(e) => {
          const files = Array.from(e.clipboardData.files);
          if (files.length === 0) return;
          // handled here; keep the ticket form's document-level paste listener out of it
          e.preventDefault();
          e.stopPropagation();
          void addFiles(files);
        }}
      />
      {attachments.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Files to attach">
          {attachments.map((a) => (
            <li
              key={a.url}
              className="inline-flex max-w-full items-center gap-1 rounded-md border bg-muted/40 py-0.5 pr-0.5 pl-2 text-xs"
            >
              <span className="truncate">{a.name}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-6"
                aria-label={`Remove ${a.name}`}
                onClick={() => setAttachments((prev) => prev.filter((x) => x.url !== a.url))}
              >
                <X className="size-3" aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <input
            ref={fileInput}
            type="file"
            multiple
            hidden
            accept={UPLOAD_ACCEPT}
            onChange={(e) => {
              void addFiles(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 gap-1.5"
            disabled={
              uploading ||
              addComment.isPending ||
              attachments.length >= COMMENT_MAX_ATTACHMENTS
            }
            onClick={() => fileInput.current?.click()}
          >
            <Paperclip className="size-3.5" aria-hidden />
            {uploading ? "Uploading…" : "Attach"}
          </Button>
          <span className="text-xs text-muted-foreground tabular-nums">
            {draft.length}/{COMMENT_MAX_LENGTH}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {onCancel && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-9"
              disabled={addComment.isPending}
              onClick={onCancel}
            >
              Cancel
            </Button>
          )}
          <Button size="sm" className="h-9" disabled={!canPost} onClick={submit}>
            {parentId ? "Reply" : "Post comment"}
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Images, videos, PDF or logs: up to {COMMENT_MAX_ATTACHMENTS} files, {MAX_UPLOAD_LABEL} each. You can also paste a screenshot.
      </p>
    </div>
  );
}

function CommentItem({
  comment: c,
  user,
  onReply,
  onDelete,
  deleting,
}: {
  comment: CommentDTO;
  user: SessionUser | null;
  onReply: () => void;
  onDelete: () => void;
  deleting: boolean;
}) {
  return (
    <div className="space-y-1 text-sm">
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
                disabled={deleting}
              >
                <Trash2 className="size-3.5" aria-hidden />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete this comment?</AlertDialogTitle>
                <AlertDialogDescription>
                  This cannot be undone.
                  {!c.parentId && " Replies to it will be deleted too."}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  className="bg-destructive text-white hover:bg-destructive/90"
                  onClick={onDelete}
                >
                  Delete
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>
      {c.body && (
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
      )}
      {c.attachmentUrls.length > 0 && (
        <div className="flex flex-wrap items-start gap-2 pt-1">
          {c.attachmentUrls.map((url) => (
            <AttachmentPreview key={url} url={url} />
          ))}
        </div>
      )}
      {user && (
        <Button
          variant="ghost"
          size="sm"
          className="-ml-2 h-7 gap-1 px-2 text-xs text-muted-foreground"
          onClick={onReply}
        >
          <Reply className="size-3.5" aria-hidden />
          Reply
        </Button>
      )}
    </div>
  );
}

export function CommentsCard({ bugId, user }: { bugId: number; user: SessionUser | null }) {
  const comments = useComments(bugId);
  const deleteComment = useDeleteComment(bugId);
  // Which thread has its inline reply box open, and whose author it should @mention.
  const [replying, setReplying] = useState<{ threadId: number; to: CommentDTO["author"] } | null>(
    null,
  );

  const items = comments.data?.data ?? [];
  const topLevel = items.filter((c) => c.parentId === null);
  const repliesByParent = new Map<number, CommentDTO[]>();
  for (const c of items) {
    if (c.parentId === null) continue;
    repliesByParent.set(c.parentId, [...(repliesByParent.get(c.parentId) ?? []), c]);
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
            {topLevel.map((c) => {
              const replies = repliesByParent.get(c.id) ?? [];
              return (
                <li key={c.id} className="space-y-2 py-2">
                  <CommentItem
                    comment={c}
                    user={user}
                    deleting={deleteComment.isPending}
                    onReply={() => setReplying({ threadId: c.id, to: c.author })}
                    onDelete={() => deleteComment.mutate(c.id)}
                  />
                  {(replies.length > 0 || replying?.threadId === c.id) && (
                    <div className="ml-3 space-y-3 border-l-2 pl-3 sm:ml-5 sm:pl-4">
                      {replies.map((r) => (
                        <CommentItem
                          key={r.id}
                          comment={r}
                          user={user}
                          deleting={deleteComment.isPending}
                          onReply={() => setReplying({ threadId: c.id, to: r.author })}
                          onDelete={() => deleteComment.mutate(r.id)}
                        />
                      ))}
                      {user && replying?.threadId === c.id && (
                        <CommentComposer
                          // remount when switching who is being replied to
                          key={replying.to.id}
                          bugId={bugId}
                          user={user}
                          parentId={c.id}
                          replyTo={replying.to}
                          placeholder={`Reply to ${replying.to.fullName}…`}
                          autoFocus
                          onPosted={() => setReplying(null)}
                          onCancel={() => setReplying(null)}
                        />
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {user && <CommentComposer bugId={bugId} user={user} />}
      </CardContent>
    </Card>
  );
}
