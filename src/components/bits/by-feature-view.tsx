"use client";

/**
 * BITS — "Bug Reports by Feature" view.
 *
 * Two levels:
 *  1. Overview — one KPI card per feature (counts by classification + status),
 *     plus a quick chip bar for direct jumps.
 *  2. Drill-down — server-paginated, sortable, filterable bug report list for
 *     the selected feature (FR-04.1); rows open the global detail dialog and a
 *     hand-off button deep-links into the Bug Grid with the same filters.
 *
 * All timestamps render in ICT (UTC+7) (NFR-04).
 */
import { useEffect, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  STATUS_STYLES,
  StatusBadge,
  TRIAGE_STYLES,
  TriageBadge,
} from "@/components/bits/badges";
import { formatICT } from "@/lib/ict";
import { useBugs, useFeatureBreakdown } from "@/lib/queries";
import { cn } from "@/lib/utils";
import {
  TRIAGE_CLASSIFICATIONS,
  WORKFLOW_STATUSES,
  WORKFLOW_LABELS,
  TRIAGE_LABELS,
  type BugListQuery,
  type FeatureStatsDTO,
  type TriageClassification,
  type WorkflowStatus,
} from "@/lib/types";
import { Pager } from "@/components/bits/pager";
import { useUiStore } from "@/store/ui";
import {
  ArrowLeft,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronRight,
  Eye,
  ListFilter,
  RotateCcw,
  Search,
  Table2,
} from "lucide-react";

const PAGE_SIZE = 10;

type SortField =
  | "id"
  | "screenName"
  | "triageClassification"
  | "workflowStatus"
  | "occurredAt";


/** Non-interactive colored dot + label + count used on the overview cards. */
function DotStat({
  label,
  count,
  dotClass,
}: {
  label: string;
  count: number;
  dotClass: string;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <span className={cn("size-2 shrink-0 rounded-full", dotClass)} aria-hidden />
      <span className="font-medium text-foreground">{count}</span>
      {label}
    </span>
  );
}

/* ------------------------------- overview --------------------------------- */

function FeatureCard({
  stats,
  onOpen,
  index = 0,
}: {
  stats: FeatureStatsDTO;
  onOpen: (id: number) => void;
  index?: number;
}) {
  return (
    <button
      type="button"
      style={{ "--i": index } as React.CSSProperties}
      onClick={() => onOpen(stats.id)}
      aria-label={`View bug reports for feature ${stats.name} (${stats.total} reports)`}
      className="group animate-row-in cursor-pointer rounded-xl border bg-card p-4 text-left shadow-sm transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="truncate font-semibold">{stats.name}</p>
        {!stats.isActive ? (
          <Badge variant="outline" className="shrink-0 text-[10px] text-muted-foreground">
            Inactive
          </Badge>
        ) : null}
      </div>

      <p className="mt-2">
        <span className="text-3xl font-bold tracking-tight">{stats.total}</span>
        <span className="ml-1.5 text-xs text-muted-foreground">
          {" "}
          {stats.total === 1 ? "report" : "reports"}
        </span>
      </p>

      <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1.5">
        <DotStat label="open" count={stats.open} dotClass="bg-warn" />
        <DotStat label="pending" count={stats.pendingTriage} dotClass="bg-info-soft-foreground" />
        <DotStat label="bugs" count={stats.confirmedBugs} dotClass="bg-destructive" />
        <DotStat label="in progress" count={stats.inProgress} dotClass="bg-warn-soft-foreground" />
        <DotStat label="ready for QA" count={stats.readyForQa} dotClass="bg-success-soft-foreground" />
        <DotStat label="done production" count={stats.doneProduction} dotClass="bg-muted-foreground" />
      </div>

      <p className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors group-hover:text-foreground">
        View reports
        <ChevronRight className="size-3.5" aria-hidden />
      </p>
    </button>
  );
}

/* ------------------------------- drill-down ------------------------------- */

interface StatChipProps {
  label: string;
  count: number;
  active: boolean;
  activeClass: string;
  onToggle?: () => void;
}

/** Clickable KPI chip in the drill-down; toggles its status/classification filter. */
function StatChip({ label, count, active, activeClass, onToggle }: StatChipProps) {
  const chipClass = cn(
    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium",
    active ? activeClass : "border-border bg-background text-muted-foreground",
  );
  if (!onToggle) {
    return (
      <span className={chipClass} aria-label={`${label}: ${count}`}>
        {label}
        <span className="rounded-full bg-background/60 px-1.5 font-semibold">{count}</span>
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={active}
      aria-label={`${label}: ${count}. ${active ? "Click to clear filter" : "Click to activate filter"}`}
      className={cn(
        chipClass,
        "cursor-pointer transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      )}
    >
      {label}
      <span className="rounded-full bg-background/60 px-1.5 font-semibold">{count}</span>
    </button>
  );
}

function SortableTh({
  label,
  field,
  sortBy,
  sortOrder,
  onSort,
  className,
}: {
  label: string;
  field: SortField;
  sortBy: SortField;
  sortOrder: "asc" | "desc";
  onSort: (field: SortField) => void;
  className?: string;
}) {
  const active = sortBy === field;
  return (
    <TableHead
      className={className}
      aria-sort={active ? (sortOrder === "asc" ? "ascending" : "descending") : "none"}
    >
      <button
        type="button"
        onClick={() => onSort(field)}
        className="inline-flex items-center gap-1 text-left font-medium hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`Sort by ${label}`}
      >
        {label}
        {active ? (
          sortOrder === "asc" ? (
            <ArrowUp className="size-3.5" aria-hidden />
          ) : (
            <ArrowDown className="size-3.5" aria-hidden />
          )
        ) : (
          <ArrowUpDown className="size-3 text-muted-foreground/50" aria-hidden />
        )}
      </button>
    </TableHead>
  );
}

function FeatureDrillDown({ stats }: { stats: FeatureStatsDTO }) {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [classification, setClassification] = useState<TriageClassification | undefined>();
  const [status, setStatus] = useState<WorkflowStatus | undefined>();
  const [sortBy, setSortBy] = useState<SortField>("id");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);

  const setSelectedBugId = useUiStore((s) => s.setSelectedBugId);
  const patchFilters = useUiStore((s) => s.patchFilters);
  const setView = useUiStore((s) => s.setView);

  /* Debounced search (300 ms) */
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const params: BugListQuery = {
    featureId: stats.id,
    page,
    pageSize: PAGE_SIZE,
    sortBy,
    sortOrder,
    search: search || undefined,
    classification,
    status,
  };
  const bugs = useBugs(params);

  const total = bugs.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(total, page * PAGE_SIZE);

  const isFiltered =
    searchInput.trim() !== "" || classification !== undefined || status !== undefined;

  const onSort = (field: SortField) => {
    if (sortBy === field) {
      setSortOrder((o) => (o === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(field);
      setSortOrder(field === "id" || field === "occurredAt" ? "desc" : "asc");
    }
  };

  const toggleClassification = (value: TriageClassification) => {
    setClassification((cur) => (cur === value ? undefined : value));
    setPage(1);
  };
  const toggleStatus = (value: WorkflowStatus) => {
    setStatus((cur) => (cur === value ? undefined : value));
    setPage(1);
  };

  const selectClassification = (value: string) => {
    setClassification(value === "all" ? undefined : (value as TriageClassification));
    setPage(1);
  };
  const selectStatus = (value: string) => {
    setStatus(value === "all" ? undefined : (value as WorkflowStatus));
    setPage(1);
  };

  const clearFilters = () => {
    setSearchInput("");
    setSearch("");
    setClassification(undefined);
    setStatus(undefined);
    setPage(1);
  };

  const openInGrid = () => {
    patchFilters({
      featureId: stats.id,
      search: searchInput,
      classification,
      status,
      clientName: "",
      dateFrom: "",
      dateTo: "",
    });
    setView("grid");
  };

  return (
    <section aria-label={`Bug reports for ${stats.name}`}>
      {/* KPI chips — horizontal scroll on mobile, wrap from sm up */}
      <div
        className="scrollbar-thin -mx-1 mb-3 flex snap-x snap-proximity items-center gap-2 overflow-x-auto px-1 py-1 sm:flex-wrap sm:overflow-visible [&>*]:shrink-0 [&>*]:snap-start"
        role="group"
        aria-label="Summary and quick filters"
      >
        <StatChip
          label="Total"
          count={stats.total}
          active
          activeClass="bg-primary text-primary-foreground border-primary"
        />
        <StatChip
          label="Open"
          count={stats.open}
          active
          activeClass={STATUS_STYLES.IN_PROGRESS}
        />
        <StatChip
          label={TRIAGE_LABELS.PENDING}
          count={stats.pendingTriage}
          active={classification === "PENDING"}
          activeClass={TRIAGE_STYLES.PENDING}
          onToggle={() => toggleClassification("PENDING")}
        />
        <StatChip
          label={TRIAGE_LABELS.BUG}
          count={stats.confirmedBugs}
          active={classification === "BUG"}
          activeClass={TRIAGE_STYLES.BUG}
          onToggle={() => toggleClassification("BUG")}
        />
        <StatChip
          label={WORKFLOW_LABELS.IN_PROGRESS}
          count={stats.inProgress}
          active={status === "IN_PROGRESS"}
          activeClass={STATUS_STYLES.IN_PROGRESS}
          onToggle={() => toggleStatus("IN_PROGRESS")}
        />
        <StatChip
          label={WORKFLOW_LABELS.READY_FOR_QA}
          count={stats.readyForQa}
          active={status === "READY_FOR_QA"}
          activeClass={STATUS_STYLES.READY_FOR_QA}
          onToggle={() => toggleStatus("READY_FOR_QA")}
        />
        <StatChip
          label={WORKFLOW_LABELS.DONE_PRODUCTION}
          count={stats.doneProduction}
          active={status === "DONE_PRODUCTION"}
          activeClass={STATUS_STYLES.DONE_PRODUCTION}
          onToggle={() => toggleStatus("DONE_PRODUCTION")}
        />
      </div>

      {/* Toolbar */}
      <div className="mb-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
        <div className="relative col-span-2 min-w-0 sm:min-w-[200px] sm:max-w-xs sm:flex-1">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search issue, screen, client..."
            aria-label="Search bug reports in this feature"
            className="pl-8"
          />
        </div>

        <Select
          value={classification ?? "all"}
          onValueChange={selectClassification}
        >
          <SelectTrigger className="w-full min-w-0 sm:w-[170px]" aria-label="Filter by classification">
            <SelectValue placeholder="Classification" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All classifications</SelectItem>
            {TRIAGE_CLASSIFICATIONS.map((c) => (
              <SelectItem key={c} value={c}>
                {TRIAGE_LABELS[c]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={status ?? "all"}
          onValueChange={selectStatus}
        >
          <SelectTrigger className="w-full min-w-0 sm:w-[150px]" aria-label="Filter by status">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {WORKFLOW_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {WORKFLOW_LABELS[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {isFiltered ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={clearFilters}
            className="col-span-2 sm:col-span-1"
          >
            <RotateCcw className="size-4" aria-hidden />
            Clear
          </Button>
        ) : null}

        <div className="col-span-2 sm:col-span-1 sm:ml-auto">
          <Button variant="outline" size="sm" onClick={openInGrid} className="w-full sm:w-auto">
            <Table2 className="size-4" aria-hidden />
            Open in Bug Grid
          </Button>
        </div>
      </div>

      {/* Mobile: card list */}
      <ul className="space-y-2 md:hidden" aria-label="Bug reports">
        {bugs.isLoading ? (
          Array.from({ length: 3 }).map((_, i) => (
            <li key={i}>
              <Skeleton className="h-28 rounded-lg" />
            </li>
          ))
        ) : (bugs.data?.data.length ?? 0) === 0 ? (
          <li className="rounded-lg border p-6 text-center">
            {isFiltered ? (
              <div className="flex flex-col items-center gap-2">
                <ListFilter className="size-5 text-muted-foreground" aria-hidden />
                <p className="text-sm text-muted-foreground">
                  No reports match the current filters.
                </p>
                <Button variant="outline" size="sm" onClick={clearFilters}>
                  <RotateCcw className="size-4" aria-hidden />
                  Clear filters
                </Button>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                No bug reports filed under {stats.name} yet.
              </p>
            )}
          </li>
        ) : (
          bugs.data?.data.map((bug, i) => (
            <li
              key={bug.id}
              style={{ "--i": i } as React.CSSProperties}
              className="animate-row-in"
            >
              <button
                type="button"
                onClick={() => setSelectedBugId(bug.id)}
                aria-label={`Open ticket #${bug.id} details`}
                className="w-full cursor-pointer rounded-lg border bg-card p-3 text-left transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-medium tabular-nums text-muted-foreground">
                    #{bug.id}
                  </span>
                  <div className="flex flex-wrap justify-end gap-1">
                    <StatusBadge value={bug.workflowStatus} />
                    <TriageBadge value={bug.triageClassification} />
                  </div>
                </div>
                <p className="mt-1 line-clamp-2 text-sm font-medium">{bug.issueSummary}</p>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {bug.screenName}
                </p>
                <p className="mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="truncate">{bug.assignee?.fullName ?? "Unassigned"}</span>
                  <span className="shrink-0 tabular-nums">{formatICT(bug.occurredAt)}</span>
                </p>
              </button>
            </li>
          ))
        )}
      </ul>

      {/* Desktop: table */}
      <div className="scrollbar-thin hidden max-h-[480px] overflow-y-auto rounded-lg border md:block">
        <Table>
          <TableHeader className="sticky top-0 z-10 bg-card shadow-[0_1px_0_0_var(--border)]">
            <TableRow>
              <SortableTh
                label="No."
                field="id"
                sortBy={sortBy}
                sortOrder={sortOrder}
                onSort={onSort}
                className="w-16"
              />
              <SortableTh
                label="Screen"
                field="screenName"
                sortBy={sortBy}
                sortOrder={sortOrder}
                onSort={onSort}
                className="min-w-[170px]"
              />
              <TableHead className="min-w-[220px]">Issue summary</TableHead>
              <SortableTh
                label="Bug or by design"
                field="triageClassification"
                sortBy={sortBy}
                sortOrder={sortOrder}
                onSort={onSort}
                className="min-w-[130px]"
              />
              <SortableTh
                label="Status"
                field="workflowStatus"
                sortBy={sortBy}
                sortOrder={sortOrder}
                onSort={onSort}
                className="min-w-[120px]"
              />
              <TableHead className="min-w-[130px]">Assignee</TableHead>
              <SortableTh
                label="Occurred At (ICT)"
                field="occurredAt"
                sortBy={sortBy}
                sortOrder={sortOrder}
                onSort={onSort}
                className="min-w-[140px]"
              />
              <TableHead className="w-12">
                <span className="sr-only">Row actions</span>
                <Eye className="size-4 text-muted-foreground" aria-hidden />
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {bugs.isLoading ? (
              Array.from({ length: 4 }).map((_, i) => (
                <TableRow key={i}>
                  {Array.from({ length: 8 }).map((__, j) => (
                    <TableCell key={j}>
                      <Skeleton className="h-4 w-full" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (bugs.data?.data.length ?? 0) === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="h-32 text-center">
                  {isFiltered ? (
                    <div className="flex flex-col items-center gap-2">
                      <ListFilter className="size-5 text-muted-foreground" aria-hidden />
                      <p className="text-sm text-muted-foreground">
                        No reports match the current filters.
                      </p>
                      <Button variant="outline" size="sm" onClick={clearFilters}>
                        <RotateCcw className="size-4" aria-hidden />
                        Clear filters
                      </Button>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      No bug reports filed under {stats.name} yet.
                    </p>
                  )}
                </TableCell>
              </TableRow>
            ) : (
              bugs.data?.data.map((bug, i) => (
                <TableRow
                  key={bug.id}
                  style={{ "--i": i } as React.CSSProperties}
                  className="animate-row-in cursor-pointer"
                  onClick={() => setSelectedBugId(bug.id)}
                >
                  <TableCell className="font-medium tabular-nums">{bug.id}</TableCell>
                  <TableCell className="max-w-[200px]">
                    <span className="block truncate" title={bug.screenName}>
                      {bug.screenName}
                    </span>
                  </TableCell>
                  <TableCell className="max-w-[320px]">
                    <span className="block truncate" title={bug.issueSummary}>
                      {bug.issueSummary}
                    </span>
                  </TableCell>
                  <TableCell>
                    <TriageBadge value={bug.triageClassification} />
                  </TableCell>
                  <TableCell>
                    <StatusBadge value={bug.workflowStatus} />
                  </TableCell>
                  <TableCell className="max-w-[140px]">
                    <span className="block truncate" title={bug.assignee?.fullName ?? ""}>
                      {bug.assignee?.fullName ?? "—"}
                    </span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap tabular-nums">
                    {formatICT(bug.occurredAt)}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      aria-label={`Open ticket #${bug.id} details`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedBugId(bug.id);
                      }}
                    >
                      <Eye className="size-4" aria-hidden />
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination footer */}
      <div className="mt-3 flex flex-col-reverse items-center gap-2 sm:flex-row sm:justify-between">
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {bugs.isLoading
            ? "Loading..."
            : `Showing ${from}–${to} of ${total} report${total === 1 ? "" : "s"}`}
        </p>
        <Pager
          page={page}
          totalPages={totalPages}
          onPageChange={setPage}
          disabled={bugs.isFetching}
        />
      </div>
    </section>
  );
}

/* -------------------------------- the view -------------------------------- */

export function ByFeatureView() {
  const breakdown = useFeatureBreakdown();
  const [selectedFeatureId, setSelectedFeatureId] = useState<number | null>(null);

  const statsList = breakdown.data?.data ?? [];
  const grandTotal = statsList.reduce((acc, s) => acc + s.total, 0);
  const grandOpen = statsList.reduce((acc, s) => acc + s.open, 0);
  const selectedStats = statsList.find((s) => s.id === selectedFeatureId) ?? null;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <h1 className="min-w-0 text-lg font-semibold sm:text-xl">
          {selectedStats ? (
            <>
              <span className="block truncate">{selectedStats.name}</span>
              <span className="block text-xs font-normal text-muted-foreground">
                Bug reports by feature
              </span>
            </>
          ) : (
            "Bug Reports by Feature"
          )}
        </h1>
        {selectedStats ? (
          <Button
            variant="ghost"
            size="sm"
            className="shrink-0"
            onClick={() => setSelectedFeatureId(null)}
            aria-label="Back to all features overview"
          >
            <ArrowLeft className="size-4" aria-hidden />
            All features
          </Button>
        ) : null}
      </div>

      {breakdown.isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-40 rounded-xl" />
          ))}
        </div>
      ) : breakdown.isError ? (
        <Alert variant="destructive">
          <AlertTitle>Failed to load feature breakdown</AlertTitle>
          <AlertDescription>
            Please try again. If the problem persists, contact a system admin.
          </AlertDescription>
        </Alert>
      ) : statsList.length === 0 ? (
        <Alert>
          <AlertTitle>No features defined</AlertTitle>
          <AlertDescription>
            Features are the master lookup used to classify bug reports. A System
            Admin can create them under the Admin view.
          </AlertDescription>
        </Alert>
      ) : (
        <>
          {/* Chip bar — quick jump */}
          <div
            className="scrollbar-thin -mx-1 flex snap-x snap-proximity items-center gap-2 overflow-x-auto px-1 py-1 sm:flex-wrap sm:overflow-visible"
            role="group"
            aria-label="Feature quick filters"
          >
            <Button
              variant={selectedFeatureId === null ? "default" : "outline"}
              size="sm"
              className="h-8 snap-start"
              onClick={() => setSelectedFeatureId(null)}
              aria-pressed={selectedFeatureId === null}
            >
              All features
              <Badge
                variant="secondary"
                className="ml-1 h-5 min-w-6 px-1 tabular-nums"
              >
                {grandTotal}
              </Badge>
            </Button>
            {statsList.map((s) => (
              <Button
                key={s.id}
                variant={selectedFeatureId === s.id ? "default" : "outline"}
                size="sm"
                className={cn(
                  "h-8 snap-start",
                  !s.isActive && "text-muted-foreground",
                  s.total === 0 && selectedFeatureId !== s.id && "text-muted-foreground",
                )}
                onClick={() => setSelectedFeatureId(s.id)}
                aria-pressed={selectedFeatureId === s.id}
              >
                <span className="max-w-[12rem] truncate">{s.name}</span>
                <Badge
                  variant="secondary"
                  className="ml-1 h-5 min-w-6 px-1 tabular-nums"
                >
                  {s.total}
                </Badge>
              </Button>
            ))}
          </div>

          {/* Overview cards or drill-down */}
          {selectedFeatureId === null ? (
            <section aria-label="All features overview">
              <p className="mb-3 text-xs text-muted-foreground">
                {grandTotal} report{grandTotal === 1 ? "" : "s"} across{" "}
                {statsList.length} feature{statsList.length === 1 ? "" : "s"} ·{" "}
                {grandOpen} open
              </p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {statsList.map((s, i) => (
                  <FeatureCard key={s.id} stats={s} index={i} onOpen={setSelectedFeatureId} />
                ))}
              </div>
            </section>
          ) : selectedStats ? (
            <FeatureDrillDown key={selectedStats.id} stats={selectedStats} />
          ) : null}
        </>
      )}
    </div>
  );
}
