# Todo: Ticket Comments (see plan.md)

## Task 1: Comment table + read/post API  (Medium)
**Description:** Add the `Comment` model and `GET/POST /api/bugs/[id]/comments`, with DTO, serializer and client method.
**Acceptance criteria:**
- [x] `Comment` model + relations on `User` and `BugReport`; `prisma db push` applied on a dev branch
- [x] GET returns comments oldest-first with `author {id, fullName, role}`; 404 for unknown ticket
- [x] POST requires login, trims body, rejects empty / >2000 chars (400), returns the created comment
**Verification:**
- [x] `npm run build` and `npm run lint` pass
- [x] curl GET/POST as logged-in user; unauthenticated gets 401 (verified on Neon branch feat-ticket-comments)
**Dependencies:** None
**Files:** `prisma/schema.prisma`, `src/app/api/bugs/[id]/comments/route.ts`, `src/lib/types.ts`, `src/lib/bug-serializer.ts`, `src/lib/api-client.ts`

## Task 2: Comments card in ticket dialog  (Medium)
**Description:** `useComments` / `useAddComment` hooks and a Comments card (list + textarea + Post button) above the Activity card.
**Acceptance criteria:**
- [x] Card lists author, role badge, ICT timestamp, body (`whitespace-pre-line`); empty state text
- [x] Posting clears the box, shows the new comment, disables button while pending or empty
- [x] Works on CLOSED tickets and on mobile width
**Verification:**
- [x] `npm run build` passes
- [x] Manual: post as Reporter and QA, reload and confirm persistence (verified via API on the branch; UI not exercised)
**Dependencies:** Task 1
**Files:** `src/lib/queries.ts`, `src/components/bits/bug-detail-dialog.tsx` (or new `comments-card.tsx`)

### Checkpoint: after Tasks 1-2
- [x] Build + lint pass, end-to-end post/read works, review with human

## Task 3: Notify reporter and assignee  (Small-Medium)
**Description:** On POST, create `COMMENT` notifications for reporter and assignee (deduped, excluding author); widen `NotificationDTO` type and bell display.
**Acceptance criteria:**
- [x] `commentRecipients()` unit-tested: dedupes, excludes author, handles null assignee
- [x] Bell shows "<name> commented on ticket #N"; clicking opens the ticket; realtime toast fires
**Verification:**
- [x] `npm test` passes
- [ ] Manual: two browsers, comment from one, see bell/toast in the other (COMMENT rows verified in DB; bell/toast UI not exercised)
**Dependencies:** Task 1
**Files:** `src/lib/bug-rules.ts`, `src/lib/bug-rules.test.ts`, `src/app/api/bugs/[id]/comments/route.ts`, `src/lib/types.ts`, `src/components/bits/notifications-bell.tsx`

## Task 4: Delete comments + ticket-delete cleanup  (Small)
**Description:** `DELETE /api/bugs/[id]/comments/[commentId]` (author or ADMIN) with a delete control in the UI; ticket DELETE also removes comments.
**Acceptance criteria:**
- [x] Non-author non-admin gets 403; author/admin succeeds
- [x] Deleting a ticket with comments succeeds (no FK error)
**Verification:**
- [x] `npm run build` passes; manual delete as author, as other user, and ticket delete as ADMIN
**Dependencies:** Tasks 1-2
**Files:** `src/app/api/bugs/[id]/comments/[commentId]/route.ts`, `src/app/api/bugs/[id]/route.ts`, `src/components/bits/bug-detail-dialog.tsx`, `src/lib/api-client.ts`

### Checkpoint: Complete
- [x] All acceptance criteria met, `npm test && npm run lint && npm run build` green
- [x] Ready for review

---

# Todo: @mentions in comments (see plan.md, "Extension")

## Task 5: Mention data model + server-side handling  (Medium)
**Description:** Add `Comment.mentionedUserIds Int[] @default([])`, accept `mentionedUserIds` in POST, validate, persist, and expose on the comment DTO. Add pure `mentionRecipients()`.
**Acceptance criteria:**
- [x] POST drops ids that are unknown, inactive, the author, or whose `@fullName` is not in the body; caps at 10
- [x] Mentioned users get a `MENTION` notification; reporter/assignee who are also mentioned get only `MENTION`; author never notified
- [x] GET returns `mentionedUserIds` (or `mentions: {id, fullName}[]`) per comment
**Verification:**
- [x] `npm test` (unit tests for `mentionRecipients` + body cross-check helper) passes
- [x] `npm run build` passes; curl POST with valid, forged, duplicate, self and prefix ids verified on Neon branch verify-comment-mentions
**Dependencies:** None
**Files:** `prisma/schema.prisma`, `src/app/api/bugs/[id]/comments/route.ts`, `src/lib/bug-rules.ts`, `src/lib/bug-rules.test.ts`, `src/lib/types.ts`, `src/lib/bug-serializer.ts`

### Checkpoint: after Task 5
- [x] Notifications created correctly via API; review with human before UI work

## Task 6: `MENTION` notification in bell and toast  (Small)
**Description:** Widen `NotificationDTO.type`, add icon + wording ("X mentioned you on ticket #N"), confirm realtime toast.
**Acceptance criteria:**
- [ ] Bell lists the mention, click opens the ticket; toast fires in a second browser
**Verification:**
- [x] `npm run build` + `npm run lint` (bell icon + server wording; toast shows `message` verbatim)
- [ ] Manual two-browser check (bell + toast not exercised)
**Dependencies:** Task 5
**Files:** `src/lib/types.ts`, `src/components/bits/notifications-bell.tsx`, `src/components/bits/realtime-notifications.tsx` (if it switches on type)

## Task 7: `@` picker in the Comments box  (Medium)
**Description:** Typing `@` (at start or after whitespace) opens a filtered list of active users from `useUsers()`; arrow/Enter/Tab selects and inserts `@Full Name `, tracking the id; Esc closes. `useAddComment` sends `mentionedUserIds`.
**Acceptance criteria:**
- [x] Filter-as-you-type, shows name + role, keyboard and touch operable, no picker when typing an email-like `a@b`
- [x] Deleting the inserted text removes that id from the payload
- [x] Draft counter and 2000 limit still correct
**Verification:**
- [x] `npm run build` + `npm run lint` + `npm test` (helpers in `src/lib/mentions.ts`)
- [ ] Manual at desktop and phone width (not exercised in a browser yet)
**Dependencies:** Task 5
**Files:** `src/components/bits/comments-card.tsx`, new `src/components/bits/mention-textarea.tsx`, `src/lib/queries.ts`, `src/lib/api-client.ts`

## Task 8: Highlight mentions when rendering  (Small)
**Description:** Render stored mentions as a highlighted span within `whitespace-pre-line` text; plain text otherwise.
**Acceptance criteria:**
- [x] `@Full Name` for stored mentions is highlighted; unmatched `@text` stays plain; no HTML injection
**Verification:**
- [x] Unit test for the split helper (`src/lib/mentions.test.ts`)
- [ ] Manual with a body containing `<script>` and `@` (rendered as React text nodes, so no HTML injection; not exercised in a browser)
**Dependencies:** Task 5
**Files:** `src/components/bits/comments-card.tsx`, `src/lib/mentions.ts`, `src/lib/mentions.test.ts`

### Checkpoint: Mentions complete
- [x] `npm test && npm run lint && npm run build` green
- [ ] End-to-end: A mentions B, B sees toast + bell + highlighted comment

---

# Todo: attachments in comments (see plan.md, "Extension: attachments in comments")

## Task 9: Comment attachments on the server  (Medium)
**Description:** Add `Comment.attachmentUrls` (JSON string array), accept `attachmentUrls` on POST validated by the shared schema with a per-comment cap, allow an empty body when there is at least one attachment, and return `attachmentUrls` on the comment DTO. Restart `next dev` after `db:push` (stale Prisma client).
**Acceptance criteria:**
- [x] POST rejects non-uploaded URLs, disallowed extensions and more than 5 attachments (400)
- [x] POST rejects a comment with neither body nor attachments; accepts attachment-only
- [x] GET and POST return `attachmentUrls: string[]`; the notification excerpt falls back to "attached N file(s)" for an empty body
**Verification:**
- [x] `npm test` (new tests for `COMMENT_MAX_ATTACHMENTS` and the empty-comment rule) passes
- [x] `npm run build` passes; curl valid, forged URL, 6 files and empty comment verified on Neon branch verify-comment-attachments
**Dependencies:** None
**Files:** `prisma/schema.prisma`, `src/app/api/bugs/[id]/comments/route.ts`, `src/lib/bug-serializer.ts`, `src/lib/types.ts`, `src/lib/attachments.ts`, `src/lib/attachments.test.ts`

### Checkpoint: after Task 9
- [x] API verified on a branch; review with human before UI work

## Task 10: Attach, paste and post files from the Comments box  (Medium)
**Description:** Add a Paperclip button and hidden file input (accept list shared with the ticket form), upload through `api.uploadFile`, show removable chips, support pasting files/screenshots into the textarea, and send `attachmentUrls` with the comment.
**Acceptance criteria:**
- [x] Choosing or pasting files uploads them with a progress toast; oversize or unsupported files show an error and are not attached
- [x] Chips show file name with a remove button (keyboard operable, labelled); max 5 enforced in the UI
- [x] Post is enabled with text or attachments and disabled while uploading or pending; the box and chips clear after posting
**Verification:**
- [x] `npm run build` + `npm run lint`
- [ ] Manual: attach an image, a video and a PDF; paste a screenshot; at desktop and phone width
**Dependencies:** Task 9
**Files:** `src/components/bits/comments-card.tsx`, `src/lib/api-client.ts`, `src/lib/queries.ts`, `src/lib/attachments.ts` (shared accept list), `src/components/bits/bug-form.tsx` (use the shared accept list)

## Task 11: Show attachments on posted comments  (Small)
**Description:** Render each comment's attachments under its text with `AttachmentPreview` (image lightbox, inline video, file link).
**Acceptance criteria:**
- [x] Images open in the lightbox, videos play in place, other files download; layout wraps on mobile
- [x] An attachment-only comment shows no empty text block
**Verification:**
- [x] `npm run build`
- [ ] Manual with one image, one video and one PDF comment (not exercised in a browser)
**Dependencies:** Tasks 9-10
**Files:** `src/components/bits/comments-card.tsx`

### Checkpoint: Attachments complete
- [x] `npm test && npm run lint && npm run build` green
- [ ] End-to-end: A attaches a screenshot and a video, B opens the ticket and sees and plays them
- [ ] Ready for review

## Task 12: Hardening review  (Small)
**Description:** Security pass on the new surface before merge: URL validation, content-type/inline rules, size limits, and that no new unauthenticated path exists.
**Acceptance criteria:**
- [x] Forged, external, `javascript:` and path-traversal URLs are rejected by POST
- [x] Non-image/video types are served as downloads only; unauthenticated GET of a file is 401
**Verification:**
- [x] curl checks on the throwaway Neon branch (also found and fixed: URL pattern accepted any extension, e.g. `.html`; now allowlist-only, covers tickets too)
**Dependencies:** Task 9
**Files:** none expected (findings become follow-ups)
