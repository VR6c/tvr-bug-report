"use client";

/**
 * BITS — My Queue: role-adaptive work lists.
 * REPORTER → action required + own reports; PRODUCT_QA → triage + QA verification;
 * DEVELOPER → assigned tickets; ADMIN → backlog overview columns.
 */
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge, TriageBadge } from "@/components/bits/badges";
import type { SessionUser } from "@/lib/types";
import type { BugReportDTO } from "@/lib/types";
import { useBugs } from "@/lib/queries";
import { formatICT } from "@/lib/ict";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/store/ui";
import { AlertTriangle } from "lucide-react";

function TicketCard({ bug }: { bug: BugReportDTO }) {
  const setSelectedBugId = useUiStore((s) => s.setSelectedBugId);
  return (
    <Card
      role="button"
      tabIndex={0}
      aria-label={`Open ticket #${bug.id}: ${bug.issueSummary}`}
      onClick={() => setSelectedBugId(bug.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setSelectedBugId(bug.id);
        }
      }}
      className="cursor-pointer gap-2 p-3 transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm font-semibold">#{bug.id}</span>
        <Badge variant="outline" className="max-w-[160px]" title={bug.feature.name}>
          <span className="min-w-0 truncate">{bug.feature.name}</span>
        </Badge>
        <span className="ml-auto flex flex-wrap items-center gap-1.5">
          <TriageBadge value={bug.triageClassification} />
          <StatusBadge value={bug.workflowStatus} />
        </span>
      </div>
      <p className="line-clamp-2 text-sm" title={bug.issueSummary}>
        {bug.issueSummary}
      </p>
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span className="font-mono">{formatICT(bug.occurredAt)}</span>
        <span className="truncate">{bug.reporter.fullName}</span>
      </div>
    </Card>
  );
}

function Section({
  title,
  count,
  isLoading,
  isEmpty,
  emptyText,
  children,
  className,
}: {
  title: string;
  count?: number;
  isLoading: boolean;
  isEmpty: boolean;
  emptyText?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("space-y-3", className)}>
      <h2 className="flex items-center gap-2 text-base font-semibold">
        {title}
        {count != null && (
          <Badge variant="secondary" className="tabular-nums">
            {count}
          </Badge>
        )}
      </h2>
      {isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : isEmpty ? (
        <p className="rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
          {emptyText ?? "Nothing waiting for you"}
        </p>
      ) : (
        <div className="stagger-children scrollbar-thin max-h-[90dvh] space-y-2 overflow-y-auto pr-1">
          {children}
        </div>
      )}
    </section>
  );
}

/** Orange "reviewer needs info" card used by the REPORTER queue. */
function ActionRequiredCard({ bug }: { bug: BugReportDTO }) {
  const setSelectedBugId = useUiStore((s) => s.setSelectedBugId);
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Reviewer needs more information on ticket #${bug.id}`}
      onClick={() => setSelectedBugId(bug.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setSelectedBugId(bug.id);
        }
      }}
      className="flex cursor-pointer items-start gap-3 rounded-lg border border-info-soft-foreground/30 bg-info-soft p-3 text-info-soft-foreground transition-colors hover:bg-info-soft/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-info-soft-foreground" aria-hidden />
      <div className="min-w-0 space-y-1">
        <p className="text-sm font-medium">
          Reviewer needs more information on ticket #{bug.id}
        </p>
        <p className="line-clamp-2 text-xs text-info-soft-foreground/90">{bug.issueSummary}</p>
        <p className="text-xs">
          Open it, update your report and respond.
        </p>
      </div>
    </div>
  );
}

export function MyQueue({ user }: { user: SessionUser }) {
  // Each role renders only some lists; fetch just those (was 6 requests per mount).
  const isReporter = user.role === "REPORTER";
  const isQa = user.role === "PRODUCT_QA";
  const isDeveloper = user.role === "DEVELOPER";
  const isAdmin = user.role === "ADMIN";

  const reporterBugs = useBugs(
    { reporterId: user.id, pageSize: 10, sortBy: "id", sortOrder: "desc" },
    { enabled: isReporter },
  );
  const needInfoBugs = useBugs(
    { reporterId: user.id, classification: "NEED_INFO", pageSize: 20, sortBy: "id", sortOrder: "desc" },
    { enabled: isReporter },
  );
  const pendingTriage = useBugs(
    { classification: "PENDING", pageSize: 20, sortBy: "id", sortOrder: "asc" },
    { enabled: isQa || isAdmin },
  );
  const awaitingQa = useBugs(
    { status: "READY_FOR_QA", pageSize: 20, sortBy: "id", sortOrder: "asc" },
    { enabled: isQa || isAdmin },
  );
  const assignedToMe = useBugs(
    { assigneeId: user.id, pageSize: 20, sortBy: "id", sortOrder: "desc" },
    { enabled: isDeveloper },
  );
  const inProgress = useBugs(
    { status: "IN_PROGRESS", pageSize: 20, sortBy: "id", sortOrder: "asc" },
    { enabled: isAdmin },
  );

  if (user.role === "REPORTER") {
    return (
      <div className="space-y-6">
        <Section
          title="Action required"
          count={needInfoBugs.data?.total ?? 0}
          isLoading={needInfoBugs.isLoading}
          isEmpty={(needInfoBugs.data?.data.length ?? 0) === 0}
          emptyText="No reviewer requests — you are all caught up"
        >
          {needInfoBugs.data?.data.map((bug) => (
            <ActionRequiredCard key={bug.id} bug={bug} />
          ))}
        </Section>
        <Section
          title="My recent reports"
          count={reporterBugs.data?.total ?? 0}
          isLoading={reporterBugs.isLoading}
          isEmpty={(reporterBugs.data?.data.length ?? 0) === 0}
          emptyText="You have not logged any tickets yet — head to New Report"
        >
          {reporterBugs.data?.data.map((bug) => (
            <TicketCard key={bug.id} bug={bug} />
          ))}
        </Section>
      </div>
    );
  }

  if (user.role === "PRODUCT_QA") {
    return (
      <div className="grid gap-6 md:grid-cols-2">
        <Section
          title="Pending feedback"
          count={pendingTriage.data?.total ?? 0}
          isLoading={pendingTriage.isLoading}
          isEmpty={(pendingTriage.data?.data.length ?? 0) === 0}
        >
          {pendingTriage.data?.data.map((bug) => (
            <TicketCard key={bug.id} bug={bug} />
          ))}
        </Section>
        <Section
          title="Awaiting QA verification"
          count={awaitingQa.data?.total ?? 0}
          isLoading={awaitingQa.isLoading}
          isEmpty={(awaitingQa.data?.data.length ?? 0) === 0}
        >
          {awaitingQa.data?.data.map((bug) => (
            <TicketCard key={bug.id} bug={bug} />
          ))}
        </Section>
      </div>
    );
  }

  if (user.role === "DEVELOPER") {
    return (
      <Section
        title="Assigned to me"
        count={assignedToMe.data?.total ?? 0}
        isLoading={assignedToMe.isLoading}
        isEmpty={(assignedToMe.data?.data.length ?? 0) === 0}
      >
        {assignedToMe.data?.data.map((bug) => (
          <TicketCard key={bug.id} bug={bug} />
        ))}
      </Section>
    );
  }

  // ADMIN — triage backlog overview
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Section
        title="Feedback backlog"
        count={pendingTriage.data?.total ?? 0}
        isLoading={pendingTriage.isLoading}
        isEmpty={(pendingTriage.data?.data.length ?? 0) === 0}
      >
        {pendingTriage.data?.data.map((bug) => (
          <TicketCard key={`pending-${bug.id}`} bug={bug} />
        ))}
      </Section>
      <Section
        title="In progress"
        count={inProgress.data?.total ?? 0}
        isLoading={inProgress.isLoading}
        isEmpty={(inProgress.data?.data.length ?? 0) === 0}
      >
        {inProgress.data?.data.map((bug) => (
          <TicketCard key={`progress-${bug.id}`} bug={bug} />
        ))}
      </Section>
      <Section
        title="Ready for QA"
        count={awaitingQa.data?.total ?? 0}
        isLoading={awaitingQa.isLoading}
        isEmpty={(awaitingQa.data?.data.length ?? 0) === 0}
      >
        {awaitingQa.data?.data.map((bug) => (
          <TicketCard key={`qa-${bug.id}`} bug={bug} />
        ))}
      </Section>
    </div>
  );
}
