-- One-off: map the old workflow statuses onto the new set. Run once before deploying.
UPDATE "BugReport" SET "workflowStatus" = 'FEEDBACK' WHERE "workflowStatus" IN ('NEW', 'TRIAGED');
UPDATE "BugReport" SET "workflowStatus" = 'DONE_PRODUCTION' WHERE "workflowStatus" = 'CLOSED';
