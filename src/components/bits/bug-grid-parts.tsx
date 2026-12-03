"use client";

/**
 * BITS — presentational pieces of the Bug Grid: stat tiles, inline triage /
 * status editors and the small-screen ticket card.
 */
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatusBadge, TriageBadge } from "@/components/bits/badges";
import { canManageStatus, canTriage } from "@/components/bits/permissions";
import {
  ALLOWED_STATUS_TRANSITIONS,
  TRIAGE_CLASSIFICATIONS,
  TRIAGE_LABELS,
  WORKFLOW_LABELS,
  WORKFLOW_STATUSES,
  type BugReportDTO,
  type SessionUser,
  type TriageClassification,
  type WorkflowStatus,
} from "@/lib/types";
import { formatICT } from "@/lib/ict";
import { cn } from "@/lib/utils";
import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Text input state that commits to the store after `delay` ms of quiet.
 * While the user has not typed, the value follows the committed one, so
 * external resets (Clear filters) need no sync effect.
 */
export function useDebouncedInput(
  committed: string,
  commit: (value: string) => void,
  delay = 400,
) {
  const [draft, setDraft] = useState<string | null>(null);
  const commitRef = useRef(commit);
  useEffect(() => {
    commitRef.current = commit;
  });
  useEffect(() => {
    if (draft === null) return;
    const timer = window.setTimeout(() => {
      commitRef.current(draft);
      setDraft(null);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [draft, delay]);
  return [draft ?? committed, setDraft, () => setDraft(null)] as const;
}

export function StatCard({
  label,
  value,
  active,
  onClick,
}: {
  label: string;
  value: number | undefined;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "rounded-lg border bg-card px-3 py-3 text-left transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-4",
        active && "border-primary bg-primary/5 ring-1 ring-primary",
      )}
    >
      <p className="truncate text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">
        {value ?? <span className="text-muted-foreground">-</span>}
      </p>
    </button>
  );
}

export function InlineTriageSelect({
  bug,
  onChange,
  className,
}: {
  bug: BugReportDTO;
  onChange: (value: TriageClassification) => void;
  className?: string;
}) {
  return (
    // stopPropagation keeps row click / Enter from opening the detail dialog
    <div onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <Select
        value={bug.triageClassification}
        onValueChange={(v) => onChange(v as TriageClassification)}
      >
        <SelectTrigger
          size="sm"
          className={cn("h-8 w-full text-xs sm:w-[130px] lg:h-7", className)}
          aria-label={`Triage classification for ticket #${bug.id}`}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {TRIAGE_CLASSIFICATIONS.map((c) => (
            <SelectItem key={c} value={c} className="text-xs">
              {TRIAGE_LABELS[c]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function InlineStatusSelect({
  bug,
  onChange,
  className,
  anyStatus = false,
}: {
  bug: BugReportDTO;
  onChange: (value: WorkflowStatus) => void;
  className?: string;
  /** ADMIN: offer every status, not just the legal transitions. */
  anyStatus?: boolean;
}) {
  const allowed = anyStatus
    ? WORKFLOW_STATUSES
    : [bug.workflowStatus, ...ALLOWED_STATUS_TRANSITIONS[bug.workflowStatus]];
  return (
    <div onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <Select
        value={bug.workflowStatus}
        onValueChange={(v) => onChange(v as WorkflowStatus)}
      >
        <SelectTrigger
          size="sm"
          className={cn("h-8 w-full text-xs sm:w-[140px] lg:h-7", className)}
          aria-label={`Workflow status for ticket #${bug.id}`}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {allowed.map((s) => (
            <SelectItem key={s} value={s} className="text-xs">
              {WORKFLOW_LABELS[s]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function CardField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1">
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      {children}
    </div>
  );
}

export function BugCard({
  bug,
  user,
  onOpen,
  onTriage,
  onStatus,
}: {
  bug: BugReportDTO;
  user: SessionUser;
  onOpen: () => void;
  onTriage: (v: TriageClassification) => void;
  onStatus: (v: WorkflowStatus) => void;
}) {
  const triageEditable = canTriage(user);
  const statusEditable = canManageStatus(user);
  return (
    <li className="flex flex-col overflow-hidden rounded-lg border bg-card transition-shadow hover:shadow-sm">
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Open ticket #${bug.id}: ${bug.issueSummary}`}
        className="flex flex-1 flex-col gap-2 p-3 text-left transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:p-4"
      >
        <span className="flex items-center gap-2">
          <span className="font-mono text-sm font-semibold">#{bug.id}</span>
          <Badge variant="outline" className="min-w-0 max-w-[180px]" title={bug.feature.name}>
            <span className="min-w-0 truncate">{bug.feature.name}</span>
          </Badge>
          <span className="ml-auto shrink-0 font-mono text-xs text-muted-foreground">
            {formatICT(bug.occurredAt)}
          </span>
        </span>
        <span className="line-clamp-2 block text-sm font-medium leading-snug">
          {bug.issueSummary}
        </span>
        <span className="block truncate text-xs text-muted-foreground">
          {bug.screenName}
          {bug.clientName ? ` · ${bug.clientName}` : ""}
        </span>
        <span className="mt-auto block truncate text-xs text-muted-foreground">
          {bug.reporter.fullName}
          {bug.assignee ? ` → ${bug.assignee.fullName}` : ""}
        </span>
      </button>
      <div className="grid grid-cols-2 gap-3 border-t bg-muted/30 px-3 py-2.5 sm:px-4">
        <CardField label="Triage">
          {triageEditable ? (
            <InlineTriageSelect bug={bug} onChange={onTriage} className="sm:w-full lg:h-8" />
          ) : (
            <TriageBadge value={bug.triageClassification} />
          )}
        </CardField>
        <CardField label="Status">
          {statusEditable ? (
            <InlineStatusSelect
              bug={bug}
              onChange={onStatus}
              anyStatus={user.role === "ADMIN"}
              className="sm:w-full lg:h-8"
            />
          ) : (
            <StatusBadge value={bug.workflowStatus} />
          )}
        </CardField>
      </div>
    </li>
  );
}
