"use client";

/**
 * BITS — global ticket detail dialog, driven by useUiStore.selectedBugId.
 * Mounted once inside AppShell so it can be opened from any view.
 */
import { useEffect, useState } from "react";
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
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { RoleBadge, StatusBadge, TriageBadge } from "@/components/bits/badges";
import { BugForm } from "@/components/bits/bug-form";
import {
  canAssign,
  canDeleteBug,
  canEditCause,
  canEditReporterFields,
  canManageStatus,
  canTriage,
} from "@/components/bits/permissions";
import { useBug, useDeleteBug, useMe, usePatchBug, useUsers } from "@/lib/queries";
import { formatICTSeconds } from "@/lib/ict";
import {
  ALLOWED_STATUS_TRANSITIONS,
  WORKFLOW_STATUSES,
  ROLE_LABELS,
  TRIAGE_CLASSIFICATIONS,
  TRIAGE_LABELS,
  WORKFLOW_LABELS,
  type AuditLogDTO,
  type TriageClassification,
  type WorkflowStatus,
} from "@/lib/types";
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Info,
  Pencil,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useUiStore } from "@/store/ui";

function basename(url: string): string {
  try {
    return decodeURIComponent(url.split("/").pop() || url);
  } catch {
    return url;
  }
}

function MetaRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap gap-x-2 gap-y-0.5 text-sm">
      <span className="w-28 shrink-0 text-muted-foreground sm:w-32">{label}</span>
      <span className="min-w-0 flex-1 break-words">{children}</span>
    </div>
  );
}

function ReadOnlyText({ value }: { value: string | null }) {
  if (value == null || value === "") {
    return <p className="text-sm text-muted-foreground">—</p>;
  }
  return <p className="whitespace-pre-line text-sm">{value}</p>;
}

/**
 * Draft textarea whose state is reset whenever the server value or ticket
 * changes (via its key) — no effect needed to stay in sync.
 */
function EditableTextarea({
  label,
  value,
  placeholder,
  disabled,
  onSave,
}: {
  label: string;
  value: string;
  placeholder: string;
  disabled: boolean;
  onSave: (trimmedOrNull: string | null) => void;
}) {
  const [draft, setDraft] = useState(value);
  const dirty = draft !== value;
  return (
    <>
      <Textarea
        rows={2}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
        disabled={disabled}
      />
      <Button
        size="sm"
        className="h-9"
        disabled={disabled || !dirty}
        onClick={() => onSave(draft.trim() || null)}
      >
        Save {label.toLowerCase()}
      </Button>
    </>
  );
}

function AuditRow({ log }: { log: AuditLogDTO }) {
  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2 text-sm">
      <span className="font-medium">{log.changedByUser.fullName}</span>
      <RoleBadge role={log.changedByUser.role} className="text-[10px]" />
      <span className="text-muted-foreground">changed</span>
      <span className="font-medium">{log.fieldName}</span>
      <span className="text-muted-foreground">from</span>
      {log.oldValue == null ? (
        <del className="text-muted-foreground">empty</del>
      ) : (
        <span className="max-w-[200px] truncate" title={log.oldValue}>
          {log.oldValue}
        </span>
      )}
      <span className="text-muted-foreground">to</span>
      {log.newValue == null ? (
        <del className="text-muted-foreground">empty</del>
      ) : (
        <span className="max-w-[200px] truncate" title={log.newValue}>
          {log.newValue}
        </span>
      )}
      <span className="ml-auto font-mono text-xs text-muted-foreground">
        {formatICTSeconds(log.changedAt)}
      </span>
    </li>
  );
}

export function BugDetailDialog() {
  const selectedBugId = useUiStore((s) => s.selectedBugId);
  const setSelectedBugId = useUiStore((s) => s.setSelectedBugId);
  const open = selectedBugId != null;

  const me = useMe();
  const user = me.data?.user ?? null;
  const bugQuery = useBug(selectedBugId);
  const patchBug = usePatchBug();
  const deleteBug = useDeleteBug();

  const bug = bugQuery.data?.bug ?? null;
  const auditLogs = bugQuery.data?.auditLogs ?? [];
  const isClosed = bug?.workflowStatus === "CLOSED";

  const [editOpen, setEditOpen] = useState(false);

  // ADMIN keeps full access on closed tickets.
  const isAdmin = user?.role === "ADMIN";
  const locked = isClosed && !isAdmin;

  const canTriageNow = !!user && canTriage(user) && !locked;
  const canCauseNow = !!user && canEditCause(user) && !locked;
  const canStatusNow = !!user && canManageStatus(user) && !locked;
  const canAssignNow = !!user && canAssign(user) && !locked;
  const users = useUsers({ enabled: open && !!canAssignNow });

  const statusOptions: WorkflowStatus[] = !bug
    ? []
    : isAdmin
      ? WORKFLOW_STATUSES
      : Array.from(
          new Set<WorkflowStatus>([
            bug.workflowStatus,
            ...ALLOWED_STATUS_TRANSITIONS[bug.workflowStatus],
          ]),
        );

  const handleDelete = () => {
    if (!bug) return;
    deleteBug.mutate(bug.id, {
      onSuccess: () => {
        toast.success(`Ticket #${bug.id} deleted`);
        setSelectedBugId(null);
      },
    });
  };

  const savePatch = (data: Parameters<typeof patchBug.mutate>[0]["data"]) => {
    if (!bug) return;
    patchBug.mutate(
      { id: bug.id, data },
      { onSuccess: () => toast.success("Ticket updated") },
    );
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setEditOpen(false);
          setSelectedBugId(null);
        }
      }}
    >
      <DialogContent className="scrollbar-thin max-h-[92dvh] overflow-y-auto sm:max-h-[85dvh] sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2 pr-6">
            Ticket #{selectedBugId}
            {bug && (
              <>
                <TriageBadge value={bug.triageClassification} />
                <StatusBadge value={bug.workflowStatus} />
              </>
            )}
          </DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-2">
            {bug ? (
              <>
                <Badge variant="outline" className="max-w-[180px]" title={bug.feature.name}>
                  <span className="min-w-0 truncate">{bug.feature.name}</span>
                </Badge>
                <span>{bug.screenName}</span>
              </>
            ) : (
              "Loading ticket details..."
            )}
          </DialogDescription>
        </DialogHeader>

        {bugQuery.isLoading && (
          <div className="space-y-3" role="status" aria-label="Loading ticket">
            <Skeleton className="h-5 w-56" />
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        )}

        {bugQuery.isError && (
          <Alert variant="destructive">
            <AlertTitle>Ticket unavailable</AlertTitle>
            <AlertDescription>
              {bugQuery.error instanceof Error
                ? bugQuery.error.message
                : "This ticket could not be loaded."}
            </AlertDescription>
          </Alert>
        )}

        {bug && (
          <div className="space-y-4">
            {bug.triageClassification === "NEED_INFO" &&
              user &&
              user.id === bug.reporter.id && (
                <Alert className="border-info-soft-foreground/30 bg-info-soft text-info-soft-foreground [&>svg]:text-info-soft-foreground">
                  <AlertTriangle className="size-4" aria-hidden />
                  <AlertTitle>Action required</AlertTitle>
                  <AlertDescription className="text-info-soft-foreground">
                    A reviewer requested more information. Please update your report
                    and respond.
                  </AlertDescription>
                </Alert>
              )}

            {locked && (
              <Alert className="text-muted-foreground">
                <CheckCircle2 className="size-4" aria-hidden />
                <AlertTitle>This ticket is closed</AlertTitle>
                <AlertDescription>
                  No further edits are possible. Open a new ticket if the issue
                  recurs.
                </AlertDescription>
              </Alert>
            )}

            {/* 1 — Defect description */}
            <Card className="gap-3 p-4">
              <CardHeader className="px-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-sm">Defect description</CardTitle>
                  {user && canEditReporterFields(user, bug) && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-9"
                      onClick={() => setEditOpen(true)}
                    >
                      <Pencil className="size-4" aria-hidden />
                      Edit report
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-3 px-0">
                <p className="whitespace-pre-line text-sm font-medium">
                  {bug.issueSummary}
                </p>
                <TextBlockLite title="Expected" value={bug.expectedBehavior} />
                <TextBlockLite title="Actual result" value={bug.actualResult} />
                <div className="space-y-1.5 border-t pt-3">
                  <MetaRow label="Client">{bug.clientName ?? "—"}</MetaRow>
                  <MetaRow label="App Version">{bug.appVersion ?? "—"}</MetaRow>
                  <MetaRow label="Device / OS">{bug.deviceOsInfo ?? "—"}</MetaRow>
                  <MetaRow label="Occurred">
                    <span className="font-mono text-xs">
                      {formatICTSeconds(bug.occurredAt)} ICT
                    </span>
                  </MetaRow>
                  <MetaRow label="Reporter">
                    <span className="inline-flex items-center gap-1.5">
                      {bug.reporter.fullName}
                      <RoleBadge role={bug.reporter.role} className="text-[10px]" />
                    </span>
                  </MetaRow>
                  <MetaRow label="Assignee">
                    {bug.assignee?.fullName ?? "Unassigned"}
                  </MetaRow>
                  <MetaRow label="Attachments">
                    {bug.attachmentUrls.length === 0 ? (
                      <span className="text-muted-foreground">No attachments</span>
                    ) : (
                      <span className="flex flex-col gap-1">
                        {bug.attachmentUrls.map((url) => (
                          <a
                            key={url}
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex max-w-full items-center gap-1.5 text-primary underline-offset-2 hover:underline"
                          >
                            <FileText className="size-3.5 shrink-0" aria-hidden />
                            <span className="truncate">{basename(url)}</span>
                          </a>
                        ))}
                      </span>
                    )}
                  </MetaRow>
                </div>
              </CardContent>
            </Card>

            {/* Nested edit dialog */}
            <Dialog open={editOpen} onOpenChange={setEditOpen}>
              <DialogContent className="scrollbar-thin max-h-[92dvh] overflow-y-auto sm:max-h-[85dvh] sm:max-w-3xl">
                <DialogHeader>
                  <DialogTitle>Edit report #{bug.id}</DialogTitle>
                  <DialogDescription>
                    Update your original submission below.
                  </DialogDescription>
                </DialogHeader>
                <BugForm
                  key={`edit-${bug.id}-${bug.updatedAt}`}
                  mode="edit"
                  bug={bug}
                  onSaved={() => setEditOpen(false)}
                  onCancel={() => setEditOpen(false)}
                />
              </DialogContent>
            </Dialog>

            {/* 2 — Triage & engineering */}
            <Card className="gap-3 p-4">
              <CardHeader className="px-0">
                <CardTitle className="text-sm">Triage &amp; engineering</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 px-0">
                <div className="space-y-1.5">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Triage classification
                  </p>
                  {canTriageNow ? (
                    <Select
                      value={bug.triageClassification}
                      onValueChange={(v) =>
                        savePatch({
                          triageClassification: v as TriageClassification,
                        })
                      }
                      disabled={patchBug.isPending}
                    >
                      <SelectTrigger
                        className="w-full sm:w-[220px]"
                        aria-label="Triage classification"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {TRIAGE_CLASSIFICATIONS.map((c) => (
                          <SelectItem key={c} value={c}>
                            {TRIAGE_LABELS[c]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <TriageBadge value={bug.triageClassification} />
                  )}
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Likely cause
                  </p>
                  {canCauseNow ? (
                    <EditableTextarea
                      key={`cause-${bug.id}-${bug.likelyCause ?? ""}`}
                      label="Likely cause"
                      value={bug.likelyCause ?? ""}
                      placeholder="Root cause of the defect"
                      disabled={patchBug.isPending}
                      onSave={(draft) => savePatch({ likelyCause: draft })}
                    />
                  ) : (
                    <ReadOnlyText value={bug.likelyCause} />
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center gap-1">
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Fix requirement
                    </p>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          tabIndex={-1}
                          aria-label="About fix requirement"
                          className="text-muted-foreground hover:text-foreground"
                        >
                          <Info className="size-3.5" aria-hidden />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent className="max-w-64">
                        One testable sentence QA will verify
                      </TooltipContent>
                    </Tooltip>
                  </div>
                  {canTriageNow ? (
                    <>
                      <EditableTextarea
                        key={`fix-${bug.id}-${bug.fixRequirement ?? ""}`}
                        label="Fix requirement"
                        value={bug.fixRequirement ?? ""}
                        placeholder="What engineering must change"
                        disabled={patchBug.isPending}
                        onSave={(draft) => savePatch({ fixRequirement: draft })}
                      />
                      <p className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Info className="size-3" aria-hidden />
                        One testable sentence QA will verify
                      </p>
                    </>
                  ) : (
                    <ReadOnlyText value={bug.fixRequirement} />
                  )}
                </div>
              </CardContent>
            </Card>

            {/* 3 — Workflow */}
            <Card className="gap-3 p-4">
              <CardHeader className="px-0">
                <CardTitle className="text-sm">Workflow</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 px-0">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Status
                    </p>
                    {canStatusNow ? (
                      <Select
                        value={bug.workflowStatus}
                        onValueChange={(v) =>
                          savePatch({ workflowStatus: v as WorkflowStatus })
                        }
                        disabled={patchBug.isPending}
                      >
                        <SelectTrigger
                          className="w-full"
                          aria-label="Workflow status"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {statusOptions.map((s) => (
                            <SelectItem key={s} value={s}>
                              {WORKFLOW_LABELS[s]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <StatusBadge value={bug.workflowStatus} />
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Assignee
                    </p>
                    {canAssignNow ? (
                      <Select
                        value={bug.assignee ? String(bug.assignee.id) : "none"}
                        onValueChange={(v) =>
                          savePatch({ assigneeId: v === "none" ? null : Number(v) })
                        }
                        disabled={patchBug.isPending || users.isLoading}
                      >
                        <SelectTrigger className="w-full" aria-label="Assignee">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Unassigned</SelectItem>
                          {(users.data?.data ?? []).map((u) => (
                            <SelectItem key={u.id} value={String(u.id)}>
                              {u.fullName} — {ROLE_LABELS[u.role]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <p className="text-sm">{bug.assignee?.fullName ?? "Unassigned"}</p>
                    )}
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Lifecycle: New → Triaged → In Progress → Ready for QA → Closed
                </p>
              </CardContent>
            </Card>

            {/* 4 — Activity */}
            <Card className="gap-3 p-4">
              <CardHeader className="px-0">
                <CardTitle className="text-sm">Activity (audit trail)</CardTitle>
              </CardHeader>
              <CardContent className="px-0">
                {auditLogs.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No changes recorded yet
                  </p>
                ) : (
                  <ul className="divide-y">
                    {auditLogs.map((log) => (
                      <AuditRow key={log.id} log={log} />
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            {/* Delete (ADMIN) */}
            {user && canDeleteBug(user) && (
              <div className="flex justify-end">
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="destructive" disabled={deleteBug.isPending}>
                      <Trash2 className="size-4" aria-hidden />
                      Delete ticket
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>
                        Delete ticket #{bug.id}?
                      </AlertDialogTitle>
                      <AlertDialogDescription>
                        This cannot be undone. The ticket and its audit trail will
                        be permanently removed.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        className="bg-destructive text-white hover:bg-destructive/90"
                        onClick={handleDelete}
                      >
                        Delete
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function TextBlockLite({ title, value }: { title: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {title}
      </p>
      <p className="whitespace-pre-line text-sm">{value}</p>
    </div>
  );
}
