# Implementation Plan: Ticket Comments

## Overview
Add a comment box to the ticket detail dialog so any signed-in user can discuss a ticket (ask for info, report back findings) without editing structured fields. Comments are stored per ticket, shown oldest-first in a new "Comments" card above the audit trail, and notify the other participants (reporter + assignee) via the existing notification bell / Neon Realtime pipeline.

## Findings from the codebase
- Stack: Next.js App Router, Prisma (Postgres, schema pushed with `prisma db push`, no migrations dir), TanStack Query, shadcn/ui, Neon Realtime for notifications.
- Detail UI: `src/components/bits/bug-detail-dialog.tsx` (624 lines). Cards are numbered 1-4; "4 — Activity (audit trail)" is where the comments card slots in just above.
- `GET /api/bugs/[id]` returns `{ bug, auditLogs }`; client: `api.getBug` -> `useBug` (`["bug", id]`).
- Notifications: `Notification.type` is a validated string (`NEED_INFO | READY_FOR_QA | ASSIGNED`), typed in `NotificationDTO` (`src/lib/types.ts`). Never notify the acting user.
- Delete route hard-deletes audit logs + notifications in a transaction; comments must be added there or the FK blocks deletion.
- Tests: `node --test src/lib/*.test.ts` (pure-logic only; no API/UI tests). Rules go in `src/lib/` to be testable.
- AGENTS.md warns this Next.js has breaking changes: read `node_modules/next/dist/docs/` (route handlers) before writing the route.
- Working tree already has uncommitted changes (bug-form, bugs/route.ts, api-client.ts). Comments work should not be mixed into that diff.

## Architecture Decisions
- **New `Comment` model** (id, bugReportId, authorId, body, createdAt) with `@@index([bugReportId])`; not folded into AuditLog, which is an immutable field-change trail.
- **Separate endpoint** `GET/POST /api/bugs/[id]/comments`, rather than bloating PATCH (whose permissions are field-based). Keeps detail GET light and lets comments refetch independently (`["comments", id]`).
- **Permissions:** any signed-in user can read and post. Closed tickets still allow comments (useful for reopen discussion); author or ADMIN can delete. No editing in v1.
- **Body:** plain text, trimmed, 1-2000 chars, rendered with `whitespace-pre-line` (no markdown/HTML, avoids XSS surface).
- **Notifications:** new type `COMMENT` sent to reporter and assignee, excluding the author. Realtime already watches the Notification table, so toasts need no extra work.
- Pure helper `commentRecipients(bug, authorId)` in `src/lib/bug-rules.ts` so it is unit-testable.

## Task List
See `tasks/todo.md`.

## Risks and Mitigations
| Risk | Impact | Mitigation |
|------|--------|------------|
| `prisma db push --accept-data-loss` against shared Neon DB | High | Additive-only change (new table); run against a Neon branch first |
| Forgetting comment cleanup in ticket DELETE | Med | Explicit task + acceptance criterion |
| Notification type union widened but UI icon/switch not updated | Low | grep `NotificationDTO["type"]` usages in Task 3 |
| Mixing with existing uncommitted work | Low | Commit/stash that first, or keep this on its own branch |

## Open Questions
- Notify only reporter + assignee (proposed), or also everyone who previously commented?
- Should comment authors be able to edit, or is delete-only enough for v1?
- Should comment creation also appear in the audit trail?

---

# Extension: @mentions in comments

## Overview
Typing `@` in the Comments box opens a picker of active users; choosing one inserts `@Full Name`. Mentioned users get a `MENTION` notification (bell + realtime toast) even if they are not the reporter/assignee, and the mention is highlighted when the comment is rendered. Today `@asda` is just plain text: nothing is detected, resolved, or notified.

## Findings
- `User` has `fullName` (with spaces, not unique) and `email` (unique) but **no username/handle**, so `@asda` cannot be resolved to a person as-is.
- `GET /api/users` already returns the active roster `{id, fullName, role}` to any signed-in user; `useUsers()` exists in `src/lib/queries.ts`. No new endpoint needed for the picker.
- `POST /api/bugs/[id]/comments` already creates notifications in the same transaction via `commentRecipients()`; mentions plug into that. Realtime watches the Notification table, so toasts are free.
- `Textarea` in `CommentsCard` is a plain controlled textarea; the picker is a new popover (check shadcn `popover`/`command` are installed).
- `NotificationDTO.type` and the bell icon map (`notifications-bell.tsx`) must gain `MENTION`.

## Architecture Decisions
- **Mention by user id, not by parsing names.** Client sends `{ body, mentionedUserIds }`; body stays plain text containing `@Full Name`. Avoids ambiguity between users with similar names and keeps the no-markdown/XSS stance.
- **Persist** as `mentionedUserIds Int[]` on `Comment` (additive column, default `[]`) so rendering is stable if users are renamed later. Chosen over a join table because we never query "comments mentioning X" in v1.
- **Server validates**: ids exist, are active, max 10, and `@fullName` really appears in body (drops stale ids if the user deleted the text). Never trust the client list for notifications.
- **Recipients** = `commentRecipients` (COMMENT) plus mentioned users (MENTION), excluding the author. A user who is both reporter and mentioned gets only the MENTION (one notification, higher signal). Pure helper `mentionRecipients()` in `src/lib/bug-rules.ts`.
- **Rendering**: split body on `@Full Name` of the stored mentioned users and wrap in a highlighted span; everything else stays plain text (no `dangerouslySetInnerHTML`).
- Mentioning does not grant access: all signed-in users can already see every ticket.

## Task List
See `tasks/todo.md` (Tasks 5-8).

## Risks and Mitigations (mentions)
| Risk | Impact | Mitigation |
|------|--------|------------|
| Duplicate full names make `@Name` ambiguous in text | Med | Ids are the source of truth; picker shows role next to name; highlight uses stored ids only |
| Client spoofs `mentionedUserIds` to spam users | Med | Server cap of 10, body-text cross-check, active-user check, never notify author |
| `prisma db push` on shared DB | Med | Additive column with default; run on a Neon branch first, as before |
| Picker breaks keyboard/mobile use in the dialog | Med | Arrow/Enter/Esc handling, `aria-` combobox roles, test at phone width |

## Open Questions
- Is `@Full Name` (with spaces) acceptable, or do you want short handles (`@asda`)? Handles need a unique `username` column on `User`, an admin UI field and a backfill; I recommend starting with full names.
- Should mentioned users also be able to be notified on CLOSED tickets? (Proposed: yes, same as comments.)
- Should email also be sent? (Proposed: no, in-app only, matching existing notifications.)

---

# Extension: attachments in comments (images, video, files)

## Overview
Let a comment carry attachments: a screenshot, a screen recording, a log or a PDF. The Comments card gets an attach button (plus paste-from-clipboard), shows chips for files being attached, and renders attachments under the comment with the same preview the ticket already uses (image lightbox, inline video, file link). A comment may be attachment-only.

## Findings
- Tickets already support attachments end to end, so this is mostly reuse:
  - `api.uploadFile(file)` (`src/lib/api-client.ts`) uploads direct-to-storage via `POST /api/upload/sign`, falling back to the `POST /api/upload` proxy; both return `{ url: "/api/files/<uuid>.<ext>" }`.
  - `src/lib/attachments.ts` holds the allowlist (png/jpg/gif/webp, pdf, txt/log/json/csv, zip, mp4/mov/webm), the 25 MB limit, and `attachmentUrlsSchema` / `isSafeAttachmentUrl`, which only accept URLs in exactly the shape the upload route returns (no external or arbitrary URLs).
  - `GET /api/files/[name]` serves them to any signed-in user; images and video inline, everything else as a download (so HTML/SVG can never render inline).
  - `AttachmentPreview` (`attachment-preview.tsx`) renders image / video / file link.
  - `BugReport.attachmentUrls` is a JSON string array; `parseAttachmentUrls` in `bug-serializer.ts` reads it.
- `bug-form.tsx` hardcodes the `accept=` list; it should come from `attachments.ts` so the two inputs cannot drift.
- Comment POST currently requires a non-empty body (`min(1)`), so an attachment-only comment needs a schema change.
- Ticket DELETE removes comment rows but never deletes stored blobs (same as ticket attachments today).
- Large files: Vercel functions cap request bodies at 4.5 MB, so videos only work through the presigned direct upload, not the proxy fallback.

## Architecture Decisions
- **Store as `Comment.attachmentUrls String @default("[]")`** (JSON string array), mirroring `BugReport.attachmentUrls`, so `parseAttachmentUrls` and `attachmentUrlsSchema` are reused unchanged. Additive column; no new table.
- **Reuse the existing upload pipeline and allowlist as is.** Comments accept exactly what tickets accept. No new endpoints.
- **Cap at 5 attachments per comment** (`COMMENT_MAX_ATTACHMENTS`), 25 MB each, enforced server-side with the shared schema; tickets keep their cap of 20.
- **Body optional when attachments exist.** The server requires `body` or at least one attachment; an empty body is stored as "".
- **Upload on select, attach on post.** Files upload immediately (progress toast, like the ticket form) and their URLs are held in state until Post; removing a chip just drops the URL.
- **Paste on the textarea only** (not document-level like the ticket form) so it cannot clash with the form's listener.
- **Notifications unchanged**; the message excerpt falls back to "attached N file(s)" when the body is empty.

## Task List
See `tasks/todo.md` (Tasks 9-12).

## Risks and Mitigations (attachments)
| Risk | Impact | Mitigation |
|------|--------|------------|
| Stale Prisma client in `next dev` after `db push` (hit this with mentions: `db.comment` undefined) | Med | Restart `npm run dev` after `db:push`; note it in the task |
| Orphaned blobs (uploaded but never posted, or comment deleted) | Low | Same as ticket attachments today; documented, not fixed in v1 |
| Any signed-in user can fetch any `/api/files/<uuid>` (not tied to a ticket) | Low | Unchanged policy; names are unguessable UUIDs |
| Comment accepts a URL it did not upload | Med | `attachmentUrlsSchema` only allows `/api/files/<uuid>.<allowed ext>` |
| Large video over the 4.5 MB proxy limit | Med | Rely on the presigned path; show the server error from `uploadFile` in a toast |
| Upload still running when the user hits Post | Med | Disable Post while uploading |
| `prisma db push` on the shared DB | Med | Additive column with default; test on a throwaway Neon branch first |

## Open Questions
- Is the current allowlist enough for "file"? Office documents (.docx, .xlsx, .pptx) are not allowed today. They could be added as download-only types for tickets and comments; I recommend adding them only if asked.
- Should deleting a comment (or ticket) also delete its stored files? Proposed: no for v1, to match ticket behaviour.
- Is 5 attachments per comment right?
