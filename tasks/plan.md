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
