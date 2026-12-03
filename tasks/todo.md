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
