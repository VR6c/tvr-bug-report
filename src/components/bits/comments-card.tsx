"use client";

/**
 * BITS — ticket discussion: comment list plus a box to post a new one.
 * Any signed-in user can comment (also on closed tickets).
 */
import { useRef, useState } from "react";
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
import { COMMENT_MAX_LENGTH, type SessionUser } from "@/lib/types";
import { Paperclip, Trash2, X } from "lucide-react";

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

  const [attachments, setAttachments] = useState<{ url: string; name: string }[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const items = comments.data?.data ?? [];
  const trimmed = draft.trim();
  const canPost = (!!trimmed || attachments.length > 0) && !uploading && !addComment.isPending;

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
      { body: trimmed, mentionedUserIds, attachmentUrls: attachments.map((a) => a.url) },
      {
        onSuccess: () => {
          setDraft("");
          setPicked([]);
          setAttachments([]);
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
              loading={users.isLoading}
              maxLength={COMMENT_MAX_LENGTH}
              onChange={(value, nextPicked) => {
                setDraft(value);
                setPicked(nextPicked);
              }}
              placeholder="Write a comment… type @ to mention someone"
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
              <Button size="sm" className="h-9" disabled={!canPost} onClick={submit}>
                Post comment
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Images, videos, PDF or logs: up to {COMMENT_MAX_ATTACHMENTS} files, {MAX_UPLOAD_LABEL} each. You can also paste a screenshot.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
