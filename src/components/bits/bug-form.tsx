"use client";

/**
 * BITS — bug report form. Used inline ("New Report" view, mode="create")
 * and inside a dialog (edit mode from the ticket detail view).
 */
import { useEffect, useRef, useState } from "react";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL, extensionOf, isImageExtension, isVideoExtension } from "@/lib/attachments";
import { FilePreviewDialog } from "@/components/bits/attachment-preview";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useCreateBug, useFeatures, useMe, usePatchBug, useUsers } from "@/lib/queries";
import { canAssign } from "@/components/bits/permissions";
import { api } from "@/lib/api-client";
import { formatICT, ictWallClockToUtc, nowIctWallClock } from "@/lib/ict";
import {
  ALLOWED_STATUS_TRANSITIONS,
  PORTALS,
  ROLE_LABELS,
  WORKFLOW_LABELS,
  WORKFLOW_STATUSES,
  type BugReportDTO,
  type Portal,
  type WorkflowStatus,
} from "@/lib/types";
import {
  FileText,
  HelpCircle,
  Send,
  X,
} from "lucide-react";
import { toast } from "sonner";

const MAX_FILE_BYTES = MAX_UPLOAD_BYTES;

/* Split a stored "Screen (Portal)" value back into base name + portal. */
function splitScreenPortal(stored: string): { base: string; portal: Portal } {
  for (const portal of PORTALS) {
    if (portal !== "Other" && stored.endsWith(` (${portal})`)) {
      return { base: stored.slice(0, stored.length - ` (${portal})`.length), portal };
    }
  }
  return { base: stored, portal: "Other" };
}

function basename(url: string): string {
  try {
    return decodeURIComponent(url.split("/").pop() || url);
  } catch {
    return url;
  }
}

function FieldLabel({
  htmlFor,
  label,
  tip,
  required,
}: {
  htmlFor: string;
  label: string;
  tip: string;
  required?: boolean;
}) {
  return (
    <div className="flex items-center gap-1">
      <Label htmlFor={htmlFor}>
        {label}
        {required && (
          <span className="text-destructive" aria-hidden>
            {" "}
            *
          </span>
        )}
      </Label>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            tabIndex={-1}
            aria-label={`About ${label}`}
            className="text-muted-foreground transition-colors hover:text-foreground"
          >
            <HelpCircle className="size-3.5" aria-hidden />
          </button>
        </TooltipTrigger>
        <TooltipContent className="max-w-64">{tip}</TooltipContent>
      </Tooltip>
    </div>
  );
}

export interface BugFormProps {
  mode: "create" | "edit";
  bug?: BugReportDTO;
  onSaved?: (bug: BugReportDTO) => void;
  onCancel?: () => void;
}

export function BugForm({ mode, bug, onSaved, onCancel }: BugFormProps) {
  const features = useFeatures();
  const me = useMe();
  // Create mode only: QA / Admin may set status and assignee up front.
  const showTriageFields = mode === "create" && canAssign(me.data?.user);
  const users = useUsers({ enabled: showTriageFields });
  const [workflowStatus, setWorkflowStatus] = useState<WorkflowStatus>("NEW");
  const [assigneeId, setAssigneeId] = useState("none");
  const statusOptions: WorkflowStatus[] =
    me.data?.user.role === "ADMIN"
      ? [...WORKFLOW_STATUSES]
      : ["NEW", ...ALLOWED_STATUS_TRANSITIONS.NEW];
  const createBug = useCreateBug();
  const patchBug = usePatchBug();

  const parsed = bug ? splitScreenPortal(bug.screenName) : null;

  const [featureId, setFeatureId] = useState(bug ? String(bug.featureId) : "");
  const [screenName, setScreenName] = useState(parsed?.base ?? "");
  const [portal, setPortal] = useState<Portal>(parsed?.portal ?? "Employee app");
  const [issueSummary, setIssueSummary] = useState(bug?.issueSummary ?? "");
  const [expectedBehavior, setExpectedBehavior] = useState(bug?.expectedBehavior ?? "");
  const [actualResult, setActualResult] = useState(bug?.actualResult ?? "");
  const [clientName, setClientName] = useState(bug?.clientName ?? "");
  const [appVersion, setAppVersion] = useState(bug?.appVersion ?? "");
  const [deviceOsInfo, setDeviceOsInfo] = useState(bug?.deviceOsInfo ?? "");
  const [occurredAt, setOccurredAt] = useState(
    bug ? formatICT(bug.occurredAt).replace(" ", "T") : nowIctWallClock(),
  );
  const [attachments, setAttachments] = useState<string[]>(bug?.attachmentUrls ?? []);
  const [uploading, setUploading] = useState(false);
  // Local copies of files uploaded in this session, so they can be previewed
  // before the report is submitted (keyed by the server URL).
  const [localFiles, setLocalFiles] = useState<Record<string, { file: File; objectUrl: string }>>({});
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const activeFeatures = (features.data?.data ?? []).filter((f) => f.isActive);
  const featureOptions = [...activeFeatures];
  if (
    bug &&
    !featureOptions.some((f) => f.id === bug.featureId)
  ) {
    featureOptions.unshift(bug.feature); // keep the current (possibly deactivated) feature selectable
  }

  const composedScreenName =
    portal === "Other" ? screenName.trim() : `${screenName.trim()} (${portal})`;

  const reset = () => {
    setFeatureId("");
    setScreenName("");
    setPortal("Employee app");
    setIssueSummary("");
    setExpectedBehavior("");
    setActualResult("");
    setClientName("");
    setAppVersion("");
    setDeviceOsInfo("");
    setOccurredAt(nowIctWallClock());
    setWorkflowStatus("NEW");
    setAssigneeId("none");
    setAttachments([]);
    Object.values(localFiles).forEach((l) => URL.revokeObjectURL(l.objectUrl));
    setLocalFiles({});
    setErrors({});
  };

  const validate = (): boolean => {
    const next: Record<string, string> = {};
    if (!featureId) next.featureId = "Please choose the affected feature.";
    if (!screenName.trim()) next.screenName = "Screen name is required.";
    else if (screenName.trim().length > 150)
      next.screenName = "Screen name must be 150 characters or fewer.";
    if (!issueSummary.trim()) next.issueSummary = "Please describe the issue.";
    if (!expectedBehavior.trim()) next.expectedBehavior = "Expected behavior is required.";
    if (!actualResult.trim()) next.actualResult = "Actual result is required.";
    if (!occurredAt) next.occurredAt = "When did it happen?";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    for (const file of Array.from(files)) {
      if (file.size > MAX_FILE_BYTES) {
        toast.error(`${file.name} exceeds the ${MAX_UPLOAD_LABEL} limit and was not uploaded.`);
        continue;
      }
      const id = toast.loading(`Uploading ${file.name}...`);
      try {
        const res = await api.uploadFile(file);
        setAttachments((prev) => [...prev, res.url]);
        setLocalFiles((prev) => ({ ...prev, [res.url]: { file, objectUrl: URL.createObjectURL(file) } }));
        toast.success(`${file.name} uploaded`, { id });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Upload failed", { id });
      }
    }
    setUploading(false);
  };

  const removeAttachment = (url: string) => {
    setAttachments((prev) => prev.filter((u) => u !== url));
    setLocalFiles((prev) => {
      if (prev[url]) URL.revokeObjectURL(prev[url].objectUrl);
      const { [url]: _removed, ...rest } = prev;
      return rest;
    });
  };

  const localFilesRef = useRef(localFiles);
  useEffect(() => {
    localFilesRef.current = localFiles;
  });
  useEffect(
    () => () => Object.values(localFilesRef.current).forEach((l) => URL.revokeObjectURL(l.objectUrl)),
    [],
  );

  const handleFilesRef = useRef(handleFiles);
  useEffect(() => {
    handleFilesRef.current = handleFiles;
  });

  // Paste files / screenshots from the clipboard (⌘V / Ctrl+V) as attachments.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = e.clipboardData?.files;
      if (!files || files.length === 0) return;
      e.preventDefault();
      void handleFilesRef.current(files);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);

  const pending = createBug.isPending || patchBug.isPending || uploading;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    const occurredIso = ictWallClockToUtc(occurredAt).toISOString();
    const trimmed = (v: string) => v.trim() || null;

    if (mode === "create") {
      createBug.mutate(
        {
          featureId: Number(featureId),
          screenName: composedScreenName,
          issueSummary: issueSummary.trim(),
          expectedBehavior: expectedBehavior.trim(),
          actualResult: actualResult.trim(),
          clientName: trimmed(clientName) ?? undefined,
          appVersion: trimmed(appVersion) ?? undefined,
          deviceOsInfo: trimmed(deviceOsInfo) ?? undefined,
          occurredAt: occurredIso,
          attachmentUrls: attachments.length > 0 ? attachments : undefined,
          ...(showTriageFields && workflowStatus !== "NEW" ? { workflowStatus } : {}),
          ...(showTriageFields && assigneeId !== "none" ? { assigneeId: Number(assigneeId) } : {}),
        },
        {
          onSuccess: (res) => {
            toast.success(`Ticket #${res.bug.id} logged`);
            reset();
            onSaved?.(res.bug);
          },
        },
      );
    } else if (bug) {
      patchBug.mutate(
        {
          id: bug.id,
          data: {
            featureId: Number(featureId),
            screenName: composedScreenName,
            issueSummary: issueSummary.trim(),
            expectedBehavior: expectedBehavior.trim(),
            actualResult: actualResult.trim(),
            clientName: trimmed(clientName),
            appVersion: trimmed(appVersion),
            deviceOsInfo: trimmed(deviceOsInfo),
            occurredAt: occurredIso,
            attachmentUrls: attachments,
          },
        },
        {
          onSuccess: (res) => {
            toast.success("Report updated");
            onSaved?.(res.bug);
          },
        },
      );
    }
  };

  return (
    <Card className="mx-auto w-full max-w-3xl gap-4 p-4 sm:p-6">
      <CardHeader className="px-0">
        <CardTitle className="text-lg">
          {mode === "create" ? "Report a new bug" : `Edit report #${bug?.id}`}
        </CardTitle>
        <CardDescription>
          {mode === "create"
            ? "Fill in what happened, what you expected, and where it happened."
            : "Update the report fields. Triage and workflow are managed by reviewers."}
        </CardDescription>
      </CardHeader>
      <CardContent className="px-0">
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <FieldLabel
                htmlFor="bug-feature"
                label="Feature"
                tip="Product module affected (managed by Admin)."
                required
              />
              <Select
                value={featureId}
                onValueChange={setFeatureId}
                disabled={features.isLoading}
              >
                <SelectTrigger
                  id="bug-feature"
                  className="w-full"
                  aria-label="Affected feature"
                  aria-invalid={!!errors.featureId}
                >
                  <SelectValue placeholder="Select a feature" />
                </SelectTrigger>
                <SelectContent>
                  {featureOptions.map((f) => (
                    <SelectItem key={f.id} value={String(f.id)}>
                      {f.name}
                      {!f.isActive ? " (inactive)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.featureId && (
                <p className="text-xs text-destructive">{errors.featureId}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <FieldLabel
                htmlFor="bug-portal"
                label="Portal"
                tip="Which application surface the issue occurs on."
              />
              <Select value={portal} onValueChange={(v) => setPortal(v as Portal)}>
                <SelectTrigger
                  id="bug-portal"
                  className="w-full"
                  aria-label="Portal"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PORTALS.map((p) => (
                    <SelectItem key={p} value={p}>
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground" aria-live="polite">
                Stored as: <span className="font-medium">{composedScreenName || "—"}</span>
              </p>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <FieldLabel
                htmlFor="bug-screen"
                label="Screen name"
                tip="The exact screen or page where the issue occurs."
                required
              />
              <Input
                id="bug-screen"
                value={screenName}
                onChange={(e) => setScreenName(e.target.value)}
                placeholder="e.g. Leave request form"
                maxLength={150}
                aria-invalid={!!errors.screenName}
              />
              {errors.screenName ? (
                <p className="text-xs text-destructive">{errors.screenName}</p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {portal === "Other"
                    ? "Used as-is (no portal suffix)."
                    : `The portal suffix " (${portal})" is appended automatically.`}
                </p>
              )}
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <FieldLabel
                htmlFor="bug-issue"
                label="Issue"
                tip="Concise description of what is wrong (1–2 sentences)."
                required
              />
              <Textarea
                id="bug-issue"
                rows={3}
                value={issueSummary}
                onChange={(e) => setIssueSummary(e.target.value)}
                placeholder="Describe what is wrong"
                aria-invalid={!!errors.issueSummary}
              />
              {errors.issueSummary && (
                <p className="text-xs text-destructive">{errors.issueSummary}</p>
              )}
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <FieldLabel
                htmlFor="bug-expected"
                label="Expected"
                tip="What the system SHOULD do instead."
                required
              />
              <Textarea
                id="bug-expected"
                rows={2}
                value={expectedBehavior}
                onChange={(e) => setExpectedBehavior(e.target.value)}
                placeholder="Describe the expected behavior"
                aria-invalid={!!errors.expectedBehavior}
              />
              {errors.expectedBehavior && (
                <p className="text-xs text-destructive">{errors.expectedBehavior}</p>
              )}
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <FieldLabel
                htmlFor="bug-result"
                label="Result"
                tip="What actually happened, including any error message."
                required
              />
              <Textarea
                id="bug-result"
                rows={2}
                value={actualResult}
                onChange={(e) => setActualResult(e.target.value)}
                placeholder="Describe the actual result"
                aria-invalid={!!errors.actualResult}
              />
              {errors.actualResult && (
                <p className="text-xs text-destructive">{errors.actualResult}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <FieldLabel
                htmlFor="bug-client"
                label="Client Name"
                tip="Leave blank if the issue is not client-specific."
              />
              <Input
                id="bug-client"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="e.g. ACME Cambodia (leave blank if not client-specific)"
              />
            </div>

            <div className="space-y-1.5">
              <FieldLabel
                htmlFor="bug-version"
                label="App Version"
                tip="Version or build where the issue was observed."
              />
              <Input
                id="bug-version"
                value={appVersion}
                onChange={(e) => setAppVersion(e.target.value)}
                placeholder="e.g. v2.4.1"
              />
            </div>

            <div className="space-y-1.5">
              <FieldLabel
                htmlFor="bug-device"
                label="Device / OS"
                tip="Device, operating system and browser used."
              />
              <Input
                id="bug-device"
                value={deviceOsInfo}
                onChange={(e) => setDeviceOsInfo(e.target.value)}
                placeholder="e.g. iOS 18, iPhone 15 or Chrome 130 / Windows 11"
              />
            </div>

            <div className="space-y-1.5">
              <FieldLabel
                htmlFor="bug-occurred"
                label="Occurred At"
                tip="When the issue happened, in Cambodia / Laos local time."
                required
              />
              <Input
                id="bug-occurred"
                type="datetime-local"
                value={occurredAt}
                onChange={(e) => setOccurredAt(e.target.value)}
                aria-invalid={!!errors.occurredAt}
              />
              <p className="text-xs text-muted-foreground">
                Cambodia / Laos time (UTC+7)
              </p>
              {errors.occurredAt && (
                <p className="text-xs text-destructive">{errors.occurredAt}</p>
              )}
            </div>

            {showTriageFields && (
              <>
                <div className="space-y-1.5">
                  <FieldLabel
                    htmlFor="bug-status"
                    label="Status"
                    tip="Starting workflow status. Defaults to New."
                  />
                  <Select
                    value={workflowStatus}
                    onValueChange={(v) => setWorkflowStatus(v as WorkflowStatus)}
                  >
                    <SelectTrigger id="bug-status" className="w-full" aria-label="Status">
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
                </div>
                <div className="space-y-1.5">
                  <FieldLabel
                    htmlFor="bug-assignee"
                    label="Assignee"
                    tip="Who should work on this ticket. Optional."
                  />
                  <Select
                    value={assigneeId}
                    onValueChange={setAssigneeId}
                    disabled={users.isLoading}
                  >
                    <SelectTrigger id="bug-assignee" className="w-full" aria-label="Assignee">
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
                </div>
              </>
            )}

            <div className="space-y-1.5 sm:col-span-2">
              <FieldLabel
                htmlFor="bug-attachments"
                label="Attachments"
                tip="Screenshots, videos or logs (max 25 MB per file). You can also paste with ⌘V / Ctrl+V."
              />
              <Input
                id="bug-attachments"
                type="file"
                multiple
                accept=".png,.jpg,.jpeg,.gif,.webp,.pdf,.txt,.log,.json,.csv,.zip,.mp4,.mov,.webm"
                disabled={uploading}
                onChange={(e) => {
                  void handleFiles(e.target.files);
                  e.target.value = "";
                }}
                className="text-xs file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-1.5 file:text-xs file:font-medium"
                aria-describedby="bug-attachments-helper"
              />
              <p id="bug-attachments-helper" className="text-xs text-muted-foreground">
                Screenshots, videos, logs or documents (max 25 MB each). Press ⌘V / Ctrl+V to paste a copied file or screenshot. Uploaded files appear below.
              </p>
              {attachments.length > 0 && (
                <ul className="flex flex-wrap gap-2 pt-1">
                  {attachments.map((url) => (
                    <li
                      key={url}
                      className="flex max-w-[240px] items-center gap-1.5 rounded-md border bg-muted/40 px-2 py-1 text-xs"
                    >
                      {(() => {
                        const src = localFiles[url]?.objectUrl ?? url;
                        const ext = extensionOf(url);
                        return (
                          <button
                            type="button"
                            onClick={() => setPreviewUrl(url)}
                            aria-label={`Preview ${basename(url)}`}
                            className="flex min-w-0 items-center gap-1.5 underline-offset-2 hover:underline"
                          >
                            {isImageExtension(ext) ? (
                              <img src={src} alt="" className="size-8 shrink-0 rounded object-cover" />
                            ) : isVideoExtension(ext) ? (
                              <video src={src} preload="metadata" muted className="size-8 shrink-0 rounded bg-black object-cover" />
                            ) : (
                              <FileText className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                            )}
                            <span className="min-w-0 truncate">{localFiles[url]?.file.name ?? basename(url)}</span>
                          </button>
                        );
                      })()}
                      <button
                        type="button"
                        onClick={() => removeAttachment(url)}
                        aria-label={`Remove attachment ${basename(url)}`}
                        className="rounded-sm p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                      >
                        <X className="size-3.5" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {previewUrl && (
                <FilePreviewDialog
                  open
                  onOpenChange={(o) => !o && setPreviewUrl(null)}
                  src={localFiles[previewUrl]?.objectUrl ?? previewUrl}
                  name={localFiles[previewUrl]?.file.name ?? basename(previewUrl)}
                  file={localFiles[previewUrl]?.file}
                />
              )}
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            {onCancel && (
              <Button
                type="button"
                variant="outline"
                onClick={onCancel}
                disabled={pending}
              >
                Cancel
              </Button>
            )}
            <Button type="submit" disabled={pending} aria-label={mode === "create" ? "Submit bug report" : "Save changes"}>
              <Send className="size-4" aria-hidden />
              {pending
                ? mode === "create"
                  ? "Submitting..."
                  : "Saving..."
                : mode === "create"
                  ? "Submit bug report"
                  : "Save changes"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
