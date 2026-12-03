"use client";

/**
 * BITS — Bug Grid: stats strip, filter bar and the color-coded 14-column grid
 * with a two-row header ("Reporter Submission" / "Triage & Engineering" /
 * "Environment & Workflow").
 */
import { useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
  BugCard,
  InlineStatusSelect,
  InlineTriageSelect,
  StatCard,
  useDebouncedInput,
} from "@/components/bits/bug-grid-parts";
import { StatusBadge, TriageBadge } from "@/components/bits/badges";
import { canExport, canManageStatus, canTriage } from "@/components/bits/permissions";
import type { SessionUser } from "@/lib/types";
import {
  ALLOWED_STATUS_TRANSITIONS,
  TRIAGE_CLASSIFICATIONS,
  TRIAGE_LABELS,
  WORKFLOW_LABELS,
  type BugListQuery,
  type BugReportDTO,
  type TriageClassification,
  type WorkflowStatus,
} from "@/lib/types";
import { useBugs, useFeatures, usePatchBug, useStats } from "@/lib/queries";
import { api } from "@/lib/api-client";
import { formatICT } from "@/lib/ict";
import { cn } from "@/lib/utils";
import { useUiStore, type UiFilters } from "@/store/ui";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BugOff,
  ChevronLeft,
  ChevronRight,
  Download,
  RotateCcw,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { toast } from "sonner";

/* ------------------------- shared filter/export helpers -------------------- */

export function bugFiltersToQuery(
  filters: UiFilters,
  extra: Partial<BugListQuery> = {},
): BugListQuery {
  return {
    search: filters.search.trim() || undefined,
    featureId: filters.featureId,
    classification: filters.classification,
    status: filters.status,
    clientName: filters.clientName.trim() || undefined,
    // Raw 'YYYY-MM-DD' ICT days — the backend converts them; never convert here.
    dateFrom: filters.dateFrom || undefined,
    dateTo: filters.dateTo || undefined,
    ...extra,
  };
}

export async function downloadExport(query: BugListQuery): Promise<void> {
  const blob = await api.exportBugs(query);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `bits-bugs-export-${new Date().toISOString().slice(0, 10)}.xlsx`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ---------------------------------- types ---------------------------------- */

type SortKey = NonNullable<BugListQuery["sortBy"]>;
type HeaderGroup = "reporter" | "triage" | "env";

const GROUP_ROW1_BG: Record<HeaderGroup, string> = {
  reporter: "bg-group-reporter",
  triage: "bg-group-triage",
  env: "bg-group-env",
};
const GROUP_ROW2_BG: Record<HeaderGroup, string> = {
  reporter: "bg-group-reporter/90",
  triage: "bg-group-triage/90",
  env: "bg-group-env/90",
};

interface ColumnDef {
  label: string;
  group: HeaderGroup;
  sortKey?: SortKey;
}

const COLUMNS: ColumnDef[] = [
  { label: "No.", group: "reporter", sortKey: "id" },
  { label: "Feature", group: "reporter", sortKey: "featureId" },
  { label: "Screen (Portal)", group: "reporter", sortKey: "screenName" },
  { label: "Issue", group: "reporter" },
  { label: "Expected", group: "reporter" },
  { label: "Result", group: "reporter" },
  { label: "Bug or by design", group: "triage" },
  { label: "Likely cause", group: "triage" },
  { label: "Fix requirement", group: "triage" },
  { label: "Workflow Status", group: "env", sortKey: "workflowStatus" },
  { label: "Client", group: "env" },
  { label: "Occurred (UTC+7)", group: "env", sortKey: "occurredAt" },
  { label: "Reporter", group: "env" },
  { label: "Assignee", group: "env" },
];

const DASH = "—";

/* ------------------------------- sub components ---------------------------- */

function ColumnTh({
  column,
  sortBy,
  sortOrder,
  onSort,
}: {
  column: ColumnDef;
  sortBy: SortKey;
  sortOrder: "asc" | "desc";
  onSort: (key: SortKey) => void;
}) {
  const sortable = !!column.sortKey;
  const isActive = sortable && sortBy === column.sortKey;
  const ariaSort = !sortable
    ? undefined
    : isActive
      ? sortOrder === "asc"
        ? ("ascending" as const)
        : ("descending" as const)
      : ("none" as const);
  const Icon = isActive ? (sortOrder === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;

  return (
    <TableHead
      scope="col"
      aria-sort={ariaSort}
      className={cn(
        GROUP_ROW2_BG[column.group],
        "text-white text-xs uppercase tracking-wide whitespace-nowrap px-3 py-2",
        column.sortKey === "id" && "sticky left-0 z-10 bg-group-reporter",
      )}
    >
      {sortable && column.sortKey ? (
        <button
          type="button"
          onClick={() => onSort(column.sortKey as SortKey)}
          className="inline-flex items-center gap-1.5 text-white hover:opacity-90"
          aria-label={`Sort by ${column.label}`}
        >
          {column.label}
          <Icon className="size-3.5 opacity-80" aria-hidden />
        </button>
      ) : (
        column.label
      )}
    </TableHead>
  );
}

/* --------------------------------- main view -------------------------------- */

export function BugGrid({ user }: { user: SessionUser }) {
  const filters = useUiStore((s) => s.filters);
  const page = useUiStore((s) => s.page);
  const pageSize = useUiStore((s) => s.pageSize);
  const patchFilters = useUiStore((s) => s.patchFilters);
  const resetFilters = useUiStore((s) => s.resetFilters);
  const setPage = useUiStore((s) => s.setPage);
  const setPageSize = useUiStore((s) => s.setPageSize);
  const setSelectedBugId = useUiStore((s) => s.setSelectedBugId);

  const patchBug = usePatchBug();
  const stats = useStats();
  const features = useFeatures();

  const [searchInput, setSearchInput, discardSearch] = useDebouncedInput(
    filters.search,
    (search) => patchFilters({ search }),
  );
  const [clientInput, setClientInput, discardClient] = useDebouncedInput(
    filters.clientName,
    (clientName) => patchFilters({ clientName }),
  );
  const [sortBy, setSortBy] = useState<SortKey>("id");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [exporting, setExporting] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  const query: BugListQuery = {
    ...bugFiltersToQuery(filters),
    sortBy,
    sortOrder,
    page,
    pageSize,
  };
  const bugs = useBugs(query);

  const data = bugs.data;
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  const toggleSort = (key: SortKey) => {
    if (sortBy === key) {
      setSortOrder((o) => (o === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(key);
      setSortOrder("asc");
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      await downloadExport(bugFiltersToQuery(filters, { sortBy, sortOrder }));
      toast.success("Export downloaded");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Export failed");
    } finally {
      setExporting(false);
    }
  };

  const noFilters =
    !filters.search &&
    !filters.featureId &&
    !filters.classification &&
    !filters.status &&
    !filters.clientName &&
    !filters.dateFrom &&
    !filters.dateTo;

  const activeFilterCount = [
    filters.featureId,
    filters.classification,
    filters.status,
    filters.clientName,
    filters.dateFrom,
    filters.dateTo,
  ].filter(Boolean).length;

  const clearAll = () => {
    discardSearch();
    discardClient();
    resetFilters();
  };

  const statCards: Array<{
    key: string;
    label: string;
    value: number | undefined;
    active: boolean;
    onClick: () => void;
  }> = [
      {
        key: "open",
        label: "Open",
        value: stats.data?.open,
        active: !filters.status && !filters.classification,
        onClick: () => patchFilters({ status: undefined, classification: undefined }),
      },
      {
        key: "pending",
        label: "Pending Triage",
        value: stats.data?.pendingTriage,
        active: filters.classification === "PENDING",
        onClick: () => patchFilters({ classification: "PENDING", status: undefined }),
      },
      {
        key: "in-progress",
        label: "In Progress",
        value: stats.data?.inProgress,
        active: filters.status === "IN_PROGRESS",
        onClick: () => patchFilters({ status: "IN_PROGRESS", classification: undefined }),
      },
      {
        key: "ready-qa",
        label: "Ready for QA",
        value: stats.data?.readyForQa,
        active: filters.status === "READY_FOR_QA",
        onClick: () => patchFilters({ status: "READY_FOR_QA", classification: undefined }),
      },
      {
        key: "total",
        label: "Total tickets",
        value: stats.data?.total,
        active: noFilters,
        onClick: () => resetFilters(),
      },
    ];

  const activeFeatures = (features.data?.data ?? []).filter((f) => f.isActive);

  return (
    <div className="space-y-4">
      {/* Stats strip */}
      <div className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-3 lg:grid-cols-5" role="group" aria-label="Ticket statistics">
        {statCards.map((card) => (
          <StatCard
            key={card.key}
            label={card.label}
            value={card.value}
            active={card.active}
            onClick={card.onClick}
          />
        ))}
      </div>

      {/* Filter toolbar */}
      <Card className="gap-3 p-3 sm:p-4">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search issue, screen, client..."
              aria-label="Search bug reports"
              className="pl-8"
            />
          </div>
          <Button
            variant="outline"
            size="sm"
            className="h-9 md:hidden"
            aria-expanded={showFilters}
            aria-controls="grid-filters"
            onClick={() => setShowFilters((v) => !v)}
          >
            <SlidersHorizontal className="size-4" aria-hidden />
            <span className="sr-only sm:not-sr-only">Filters</span>
            {activeFilterCount > 0 && (
              <Badge variant="secondary" className="px-1.5 tabular-nums">
                {activeFilterCount}
              </Badge>
            )}
          </Button>
          {canExport(user) && (
            <Button
              variant="outline"
              size="sm"
              className="h-9"
              onClick={handleExport}
              disabled={exporting}
              aria-label="Export current grid to Excel"
            >
              <Download className="size-4" aria-hidden />
              <span className="hidden sm:inline">{exporting ? "Exporting..." : "Export"}</span>
            </Button>
          )}
        </div>

        <div
          id="grid-filters"
          className={cn(
            "gap-2 border-t pt-3 sm:grid-cols-2 lg:grid-cols-12",
            showFilters ? "grid" : "hidden md:grid",
          )}
        >
          <div className="lg:col-span-3">
            <Select
              value={filters.featureId != null ? String(filters.featureId) : "all"}
              onValueChange={(v) =>
                patchFilters({ featureId: v === "all" ? undefined : Number(v) })
              }
            >
              <SelectTrigger className="w-full" aria-label="Filter by feature">
                <SelectValue placeholder="All features" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All features</SelectItem>
                {activeFeatures.map((f) => (
                  <SelectItem key={f.id} value={String(f.id)}>
                    {f.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="lg:col-span-3">
            <Select
              value={filters.classification ?? "all"}
              onValueChange={(v) =>
                patchFilters({
                  classification: v === "all" ? undefined : (v as TriageClassification),
                })
              }
            >
              <SelectTrigger className="w-full" aria-label="Filter by triage classification">
                <SelectValue placeholder="All triage" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All triage</SelectItem>
                {TRIAGE_CLASSIFICATIONS.map((c) => (
                  <SelectItem key={c} value={c}>
                    {TRIAGE_LABELS[c]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="lg:col-span-3">
            <Select
              value={filters.status ?? "all"}
              onValueChange={(v) =>
                patchFilters({
                  status: v === "all" ? undefined : (v as WorkflowStatus),
                })
              }
            >
              <SelectTrigger className="w-full" aria-label="Filter by workflow status">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {(Object.keys(WORKFLOW_LABELS) as WorkflowStatus[]).map((s) => (
                  <SelectItem key={s} value={s}>
                    {WORKFLOW_LABELS[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="lg:col-span-3">
            <Input
              value={clientInput}
              onChange={(e) => setClientInput(e.target.value)}
              placeholder="Client"
              aria-label="Filter by client name"
            />
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:col-span-2 lg:col-span-12">
            <div className="flex items-center gap-2">
              <label htmlFor="filter-date-from" className="text-xs font-medium text-muted-foreground">
                From
              </label>
              <Input
                id="filter-date-from"
                type="date"
                value={filters.dateFrom}
                onChange={(e) => patchFilters({ dateFrom: e.target.value })}
                aria-label="From date (ICT)"
                className="w-auto"
              />
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="filter-date-to" className="text-xs font-medium text-muted-foreground">
                To
              </label>
              <Input
                id="filter-date-to"
                type="date"
                value={filters.dateTo}
                onChange={(e) => patchFilters({ dateTo: e.target.value })}
                aria-label="To date (ICT)"
                className="w-auto"
              />
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto h-9"
              onClick={clearAll}
              disabled={noFilters}
              aria-label="Clear all filters"
            >
              <RotateCcw className="size-4" aria-hidden />
              Clear
            </Button>
          </div>
        </div>
      </Card>

      {/* Grid card */}
      <Card className="gap-4 p-4 sm:p-6">
        <CardHeader className="px-0">
          <CardTitle className="text-base">Bug reports</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          {bugs.isError && (
            <Alert variant="destructive" className="mb-3">
              <AlertTitle>Failed to load bug reports</AlertTitle>
              <AlertDescription>
                {bugs.error instanceof Error ? bugs.error.message : "Please try again."}
              </AlertDescription>
            </Alert>
          )}

          {/* Below xl: card list (1 col phones, 2 col tablets) */}
          <ul className="grid gap-3 sm:grid-cols-2 xl:hidden" aria-label="Bug reports">
            {bugs.isLoading &&
              Array.from({ length: 4 }).map((_, i) => (
                <li key={`m-skeleton-${i}`}>
                  <Skeleton className="h-40 w-full" />
                </li>
              ))}
            {!bugs.isLoading && data && data.data.length === 0 && (
              <li className="flex flex-col items-center gap-2 px-3 py-10 text-center sm:col-span-2">
                <BugOff className="size-10 text-muted-foreground/50" aria-hidden />
                <p className="text-sm font-medium">No bug reports match your filters</p>
                <Button variant="ghost" size="sm" onClick={clearAll}>
                  <RotateCcw className="size-4" aria-hidden />
                  Clear filters
                </Button>
              </li>
            )}
            {!bugs.isLoading &&
              data?.data.map((bug) => (
                <BugCard
                  key={bug.id}
                  bug={bug}
                  user={user}
                  onOpen={() => setSelectedBugId(bug.id)}
                  onTriage={(v) =>
                    patchBug.mutate({ id: bug.id, data: { triageClassification: v } })
                  }
                  onStatus={(v) =>
                    patchBug.mutate({ id: bug.id, data: { workflowStatus: v } })
                  }
                />
              ))}
          </ul>

          {/* xl and up: full 14-column grid */}
          <div className="scrollbar-thin hidden overflow-x-auto rounded-lg border xl:block">
            <Table className="min-w-[1500px]">
              <TableHeader>
                {/* Row 1 — group headers */}
                <TableRow className="border-b-0 hover:bg-transparent">
                  <TableHead
                    colSpan={6}
                    scope="colgroup"
                    className={cn(GROUP_ROW1_BG.reporter, "text-center text-xs font-semibold uppercase tracking-wider text-white px-3 py-2")}
                  >
                    Reporter Submission
                  </TableHead>
                  <TableHead
                    colSpan={3}
                    scope="colgroup"
                    className={cn(GROUP_ROW1_BG.triage, "text-center text-xs font-semibold uppercase tracking-wider text-white px-3 py-2")}
                  >
                    Triage &amp; Engineering
                  </TableHead>
                  <TableHead
                    colSpan={5}
                    scope="colgroup"
                    className={cn(GROUP_ROW1_BG.env, "text-center text-xs font-semibold uppercase tracking-wider text-white px-3 py-2")}
                  >
                    Environment &amp; Workflow
                  </TableHead>
                </TableRow>
                {/* Row 2 — column headers */}
                <TableRow className="hover:bg-transparent">
                  {COLUMNS.map((column) => (
                    <ColumnTh
                      key={column.label}
                      column={column}
                      sortBy={sortBy}
                      sortOrder={sortOrder}
                      onSort={toggleSort}
                    />
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {bugs.isLoading &&
                  Array.from({ length: 5 }).map((_, i) => (
                    <TableRow key={`skeleton-${i}`} className="hover:bg-transparent">
                      <TableCell colSpan={14} className="px-3 py-1">
                        <Skeleton className="h-10 w-full" />
                      </TableCell>
                    </TableRow>
                  ))}

                {!bugs.isLoading && data && data.data.length === 0 && (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={14} className="px-3 py-12">
                      <div className="flex flex-col items-center gap-2 text-center">
                        <BugOff className="size-10 text-muted-foreground/50" aria-hidden />
                        <p className="text-sm font-medium">No bug reports match your filters</p>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="mt-1"
                          onClick={clearAll}
                        >
                          <RotateCcw className="size-4" aria-hidden />
                          Clear filters
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                )}

                {!bugs.isLoading &&
                  data?.data.map((bug) => {
                    return (
                      <TableRow
                        key={bug.id}
                        tabIndex={0}
                        aria-label={`Open ticket #${bug.id}: ${bug.issueSummary}`}
                        onClick={() => setSelectedBugId(bug.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedBugId(bug.id);
                          }
                        }}
                        className="group/row cursor-pointer"
                      >
                        <TableCell className="sticky left-0 z-[1] w-16 bg-card px-3 py-2 font-mono font-semibold group-hover/row:bg-muted">
                          #{bug.id}
                        </TableCell>
                        <TableCell className="px-3 py-2">
                          <Badge variant="outline" className="max-w-[150px]" title={bug.feature.name}>
                            <span className="min-w-0 truncate">{bug.feature.name}</span>
                          </Badge>
                        </TableCell>
                        <TableCell className="px-3 py-2">
                          <span className="line-clamp-2 block w-[160px] whitespace-normal break-words" title={bug.screenName}>
                            {bug.screenName}
                          </span>
                        </TableCell>
                        <TableCell className="px-3 py-2">
                          <span className="line-clamp-2 block w-[280px] max-w-[280px] whitespace-normal break-words" title={bug.issueSummary}>
                            {bug.issueSummary}
                          </span>
                        </TableCell>
                        <TableCell className="px-3 py-2">
                          <span className="line-clamp-2 block w-[200px] max-w-[200px] whitespace-normal break-words" title={bug.expectedBehavior}>
                            {bug.expectedBehavior}
                          </span>
                        </TableCell>
                        <TableCell className="px-3 py-2">
                          <span className="line-clamp-2 block w-[200px] max-w-[200px] whitespace-normal break-words" title={bug.actualResult}>
                            {bug.actualResult}
                          </span>
                        </TableCell>
                        <TableCell className="px-3 py-2">
                          {canTriage(user) ? (
                            <InlineTriageSelect
                              bug={bug}
                              onChange={(v) =>
                                patchBug.mutate({
                                  id: bug.id,
                                  data: { triageClassification: v },
                                })
                              }
                            />
                          ) : (
                            <TriageBadge value={bug.triageClassification} />
                          )}
                        </TableCell>
                        <TableCell className="px-3 py-2">
                          <span
                            className="line-clamp-2 block w-[200px] max-w-[200px] whitespace-normal break-words"
                            title={bug.likelyCause ?? undefined}
                          >
                            {bug.likelyCause ?? DASH}
                          </span>
                        </TableCell>
                        <TableCell className="px-3 py-2">
                          <span
                            className="line-clamp-2 block w-[200px] max-w-[200px] whitespace-normal break-words"
                            title={bug.fixRequirement ?? undefined}
                          >
                            {bug.fixRequirement ?? DASH}
                          </span>
                        </TableCell>
                        <TableCell className="px-3 py-2">
                          {canManageStatus(user) ? (
                            <InlineStatusSelect
                              bug={bug}
                              anyStatus={user.role === "ADMIN"}
                              onChange={(v) =>
                                patchBug.mutate({ id: bug.id, data: { workflowStatus: v } })
                              }
                            />
                          ) : (
                            <StatusBadge value={bug.workflowStatus} />
                          )}
                        </TableCell>
                        <TableCell className="px-3 py-2">
                          <span className="block max-w-[140px] truncate" title={bug.clientName ?? undefined}>
                            {bug.clientName ?? DASH}
                          </span>
                        </TableCell>
                        <TableCell className="px-3 py-2 font-mono text-xs whitespace-nowrap">
                          {formatICT(bug.occurredAt)}
                        </TableCell>
                        <TableCell className="px-3 py-2">{bug.reporter.fullName}</TableCell>
                        <TableCell className="px-3 py-2">
                          {bug.assignee?.fullName ?? DASH}
                        </TableCell>
                      </TableRow>
                    );
                  })}
              </TableBody>
            </Table>
          </div>

          {/* Pagination */}
          <div className="mt-4 flex flex-col gap-3 border-t pt-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">Rows</span>
                <Select
                  value={String(pageSize)}
                  onValueChange={(v) => setPageSize(Number(v))}
                >
                  <SelectTrigger size="sm" className="w-[72px]" aria-label="Rows per page">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[10, 20, 50, 100].map((n) => (
                      <SelectItem key={n} value={String(n)}>
                        {n}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <span className="text-xs text-muted-foreground" aria-live="polite">
                {from}–{to} of {total} tickets
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 sm:justify-end">
              <Button
                variant="outline"
                size="icon"
                className="size-10 sm:size-8"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
                aria-label="Previous page"
              >
                <ChevronLeft className="size-4" aria-hidden />
              </Button>
              <span className="text-xs text-muted-foreground">
                Page {page} of {totalPages}
              </span>
              <Button
                variant="outline"
                size="icon"
                className="size-10 sm:size-8"
                disabled={page >= totalPages}
                onClick={() => setPage(page + 1)}
                aria-label="Next page"
              >
                <ChevronRight className="size-4" aria-hidden />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
