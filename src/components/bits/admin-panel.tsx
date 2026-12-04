"use client";

/**
 * BITS — Admin panel: feature management, user management, import/export, audit log.
 */
import { useRef, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RoleBadge } from "@/components/bits/badges";
import { canExport, canImport } from "@/components/bits/permissions";
import { downloadExport, bugFiltersToQuery } from "@/components/bits/bug-grid";
import {
  useAuditLogs,
  useCreateFeature,
  useCreateUser,
  useDeleteFeature,
  useDeleteUser,
  useFeatures,
  useUpdateFeature,
  useUpdateUser,
  useUsers,
} from "@/lib/queries";
import { api } from "@/lib/api-client";
import { formatICTDate, formatICTSeconds } from "@/lib/ict";
import { cn } from "@/lib/utils";
import { ROLES, ROLE_LABELS, type ImportResultDTO, type Role, type SessionUser } from "@/lib/types";
import { useUiStore } from "@/store/ui";
import {
  CheckCircle2,
  Download,
  Pencil,
  Plus,
  Trash2,
  Upload,
  UserPlus,
} from "lucide-react";
import { Pager } from "@/components/bits/pager";
import { toast } from "sonner";
import { initials } from "@/lib/utils";

function DeleteButton({
  label,
  description,
  disabled,
  onConfirm,
}: {
  label: string;
  description: string;
  disabled?: boolean;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-8 text-destructive hover:text-destructive"
          disabled={disabled}
          aria-label={label}
        >
          <Trash2 className="size-4" aria-hidden />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{label}?</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>Delete</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function EditNameButton({
  label,
  title,
  description,
  initialValue,
  maxLength,
  disabled,
  onSave,
}: {
  label: string;
  title: string;
  description: string;
  initialValue: string;
  maxLength: number;
  disabled?: boolean;
  onSave: (value: string, close: () => void) => void;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (trimmed.length < 2) {
      setError("Name must be at least 2 characters.");
      return;
    }
    if (trimmed === initialValue) {
      setOpen(false);
      return;
    }
    onSave(trimmed, () => setOpen(false));
  };

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        className="size-8"
        disabled={disabled}
        aria-label={label}
        onClick={() => {
          setValue(initialValue);
          setError(null);
          setOpen(true);
        }}
      >
        <Pencil className="size-4" aria-hidden />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4" noValidate>
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <Input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              maxLength={maxLength}
              aria-label={title}
              autoComplete="off"
              autoFocus
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={disabled}>
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function AdminPanel({ user }: { user: SessionUser }) {
  return (
    <Tabs defaultValue="features" className="gap-4">
      <TabsList className="w-full max-w-full justify-start overflow-x-auto">
        <TabsTrigger value="features">Features</TabsTrigger>
        <TabsTrigger value="users">Users</TabsTrigger>
        <TabsTrigger value="io">Import / Export</TabsTrigger>
        <TabsTrigger value="audit">Audit Log</TabsTrigger>
      </TabsList>
      <TabsContent value="features">
        <FeaturesTab />
      </TabsContent>
      <TabsContent value="users">
        <UsersTab currentUser={user} />
      </TabsContent>
      <TabsContent value="io">
        <ImportExportTab user={user} />
      </TabsContent>
      <TabsContent value="audit">
        <AuditLogTab />
      </TabsContent>
    </Tabs>
  );
}

/* -------------------------------- features -------------------------------- */

function FeaturesTab() {
  const features = useFeatures();
  const createFeature = useCreateFeature();
  const updateFeature = useUpdateFeature();
  const deleteFeature = useDeleteFeature();
  const [name, setName] = useState("");

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error("Please enter a feature name.");
      return;
    }
    createFeature.mutate(trimmed, {
      onSuccess: () => {
        toast.success(`Feature "${trimmed}" created`);
        setName("");
      },
    });
  };

  const data = features.data?.data ?? [];

  return (
    <Card className="gap-4 p-4 sm:p-6">
      <CardHeader className="px-0">
        <CardTitle className="text-base">Features</CardTitle>
        <CardDescription>
          Product modules reporters can choose from. Deactivated features stay
          visible on existing tickets but disappear from the report form.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 px-0">
        <form onSubmit={add} className="flex gap-2">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="New feature name, e.g. Payroll"
            aria-label="New feature name"
            maxLength={100}
            className="max-w-sm"
          />
          <Button type="submit" disabled={createFeature.isPending}>
            <Plus className="size-4" aria-hidden />
            Add feature
          </Button>
        </form>

        <div className="overflow-x-auto scrollbar-thin">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Feature</TableHead>
                <TableHead>State</TableHead>
                <TableHead className="text-right">Active</TableHead>
                <TableHead className="w-24" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {features.isLoading && (
                <TableRow>
                  <TableCell colSpan={4} className="py-4 text-center text-sm text-muted-foreground">
                    Loading features...
                  </TableCell>
                </TableRow>
              )}
              {!features.isLoading && data.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="py-6 text-center text-sm text-muted-foreground">
                    No features yet — add the first one above.
                  </TableCell>
                </TableRow>
              )}
              {data.map((feature, i) => (
                <TableRow
                  key={feature.id}
                  style={{ "--i": i } as React.CSSProperties}
                  className={cn("animate-row-in", !feature.isActive && "text-muted-foreground")}
                >
                  <TableCell className={feature.isActive ? "font-medium" : ""}>
                    {feature.name}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">
                      {feature.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <Switch
                      checked={feature.isActive}
                      disabled={updateFeature.isPending}
                      aria-label={`Toggle feature ${feature.name}`}
                      onCheckedChange={(checked) =>
                        updateFeature.mutate({
                          id: feature.id,
                          patch: { isActive: checked },
                        })
                      }
                    />
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right">
                    <EditNameButton
                      label={`Rename feature ${feature.name}`}
                      title="Rename feature"
                      description="Existing bug reports keep this feature and show the new name."
                      initialValue={feature.name}
                      maxLength={100}
                      disabled={updateFeature.isPending}
                      onSave={(value, close) =>
                        updateFeature.mutate(
                          { id: feature.id, patch: { name: value } },
                          {
                            onSuccess: () => {
                              toast.success(`Feature renamed to "${value}"`);
                              close();
                            },
                          },
                        )
                      }
                    />
                    <DeleteButton
                      label={`Delete feature ${feature.name}`}
                      description="This permanently removes the feature. Features used by bug reports cannot be deleted; deactivate them instead."
                      disabled={deleteFeature.isPending}
                      onConfirm={() =>
                        deleteFeature.mutate(feature.id, {
                          onSuccess: () => toast.success(`Feature "${feature.name}" deleted`),
                        })
                      }
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}

/* ---------------------------------- users --------------------------------- */

function UsersTab({ currentUser }: { currentUser: SessionUser }) {
  const users = useUsers();
  const createUser = useCreateUser();
  const updateUser = useUpdateUser();
  const deleteUser = useDeleteUser();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("REPORTER");
  const [formError, setFormError] = useState<string | null>(null);

  const openDialog = () => {
    setFullName("");
    setEmail("");
    setPassword("");
    setRole("REPORTER");
    setFormError(null);
    setDialogOpen(true);
  };

  const submitUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim() || password.length < 10) {
      setFormError("Name and email are required; password needs at least 10 characters.");
      return;
    }
    createUser.mutate(
      { fullName: fullName.trim(), email: email.trim(), password, role },
      {
        onSuccess: () => {
          toast.success(`User ${fullName.trim()} created`);
          setDialogOpen(false);
        },
      },
    );
  };

  const data = users.data?.data ?? [];

  return (
    <Card className="gap-4 p-4 sm:p-6">
      <CardHeader className="px-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1.5">
            <CardTitle className="text-base">Users</CardTitle>
            <CardDescription>
              Manage accounts and roles. You cannot change or delete your own account.
            </CardDescription>
          </div>
          <Button onClick={openDialog} className="h-9">
            <UserPlus className="size-4" aria-hidden />
            Add user
          </Button>
        </div>
      </CardHeader>
      <CardContent className="px-0">
        <div className="overflow-x-auto scrollbar-thin">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead className="text-right">Active</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="w-24" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.isLoading && (
                <TableRow>
                  <TableCell colSpan={6} className="py-4 text-center text-sm text-muted-foreground">
                    Loading users...
                  </TableCell>
                </TableRow>
              )}
              {data.map((u, idx) => {
                const isSelf = u.id === currentUser.id;
                return (
                  <TableRow
                    key={u.id}
                    style={{ "--i": idx } as React.CSSProperties}
                    className={cn("animate-row-in", !u.isActive && "text-muted-foreground")}
                  >
                    <TableCell>
                      <span className="flex items-center gap-2">
                        <Avatar className="size-7">
                          <AvatarFallback className="text-[10px]">
                            {initials(u.fullName)}
                          </AvatarFallback>
                        </Avatar>
                        <span className="font-medium">
                          {u.fullName}
                          {isSelf && (
                            <span className="ml-1 text-xs text-muted-foreground">(you)</span>
                          )}
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{u.email}</TableCell>
                    <TableCell>
                      <Select
                        value={u.role}
                        disabled={isSelf || updateUser.isPending}
                        onValueChange={(v) =>
                          updateUser.mutate({
                            id: u.id,
                            patch: { role: v as Role },
                          })
                        }
                      >
                        <SelectTrigger
                          size="sm"
                          className="w-[170px]"
                          aria-label={`Role for ${u.fullName}`}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ROLES.map((r) => (
                            <SelectItem key={r} value={r}>
                              {ROLE_LABELS[r]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell className="text-right">
                      <Switch
                        checked={u.isActive}
                        disabled={isSelf || updateUser.isPending}
                        aria-label={`Toggle active state for ${u.fullName}`}
                        onCheckedChange={(checked) =>
                          updateUser.mutate({ id: u.id, patch: { isActive: checked } })
                        }
                      />
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatICTDate(u.createdAt)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right">
                      <EditNameButton
                        label={`Edit name of ${u.fullName}`}
                        title="Edit user name"
                        description={`Changes the display name for ${u.email}.`}
                        initialValue={u.fullName}
                        maxLength={100}
                        disabled={updateUser.isPending}
                        onSave={(value, close) =>
                          updateUser.mutate(
                            { id: u.id, patch: { fullName: value } },
                            {
                              onSuccess: () => {
                                toast.success(`User renamed to ${value}`);
                                close();
                              },
                            },
                          )
                        }
                      />
                      <DeleteButton
                        label={`Delete user ${u.fullName}`}
                        description="This permanently removes the account. Users with bug history cannot be deleted; deactivate them instead."
                        disabled={isSelf || deleteUser.isPending}
                        onConfirm={() =>
                          deleteUser.mutate(u.id, {
                            onSuccess: () => toast.success(`User ${u.fullName} deleted`),
                          })
                        }
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </CardContent>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add user</DialogTitle>
            <DialogDescription>
              Create a new account with a role. The user signs in immediately with
              the given credentials.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitUser} className="space-y-4" noValidate>
            {formError && (
              <Alert variant="destructive">
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="new-user-name">Full name</Label>
              <Input
                id="new-user-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Malis Oeun"
                autoComplete="off"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-user-email">Email</Label>
              <Input
                id="new-user-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@bits.app"
                autoComplete="off"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-user-password">Password</Label>
              <Input
                id="new-user-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 10 characters"
                autoComplete="new-password"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-user-role">Role</Label>
              <Select value={role} onValueChange={(v) => setRole(v as Role)}>
                <SelectTrigger id="new-user-role" className="w-full" aria-label="Role">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROLES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
                disabled={createUser.isPending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createUser.isPending}>
                {createUser.isPending ? "Creating..." : "Create user"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

/* ------------------------------ import / export ---------------------------- */

function ImportExportTab({ user }: { user: SessionUser }) {
  const filters = useUiStore((s) => s.filters);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<ImportResultDTO | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);

  const handleExport = async () => {
    setExporting(true);
    try {
      await downloadExport(bugFiltersToQuery(filters));
      toast.success("Export downloaded");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Export failed");
    } finally {
      setExporting(false);
    }
  };

  const handleImport = async () => {
    if (!file) {
      toast.error("Choose an .xlsx file first.");
      return;
    }
    setImporting(true);
    setResult(null);
    try {
      const res = await api.importExcel(file);
      setResult(res);
      if (res.imported === 0 && res.updated === 0) {
        toast.info("Nothing to import — all rows were skipped or already up to date");
      } else {
        toast.success(
          `Imported ${res.imported} new ticket${res.imported === 1 ? "" : "s"}` +
            (res.updated > 0 ? `, updated ${res.updated}` : ""),
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Import failed");
    } finally {
      setImporting(false);
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card className="gap-4 p-4 sm:p-6">
        <CardHeader className="px-0">
          <CardTitle className="text-base">Export</CardTitle>
          <CardDescription>
            Download the current grid as a color-coded .xlsx (matches
            bug-report-template.xlsx). Current filters are applied.
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          <Button
            onClick={handleExport}
            disabled={!canExport(user) || exporting}
            className="h-9"
            aria-label="Export grid to Excel"
          >
            <Download className="size-4" aria-hidden />
            {exporting ? "Exporting..." : "Export .xlsx"}
          </Button>
          {!canExport(user) && (
            <p className="mt-2 text-xs text-destructive">
              Your role cannot export data.
            </p>
          )}
        </CardContent>
      </Card>

      <Card className="gap-4 p-4 sm:p-6">
        <CardHeader className="px-0">
          <CardTitle className="text-base">Import</CardTitle>
          <CardDescription>
            Import tickets from a legacy bug-report-template.xlsx file. Sample
            rows containing &quot;e.g.&quot; values are skipped automatically. Rows whose
            No. matches an existing ticket are updated in place (audit-logged);
            the rest are created as new tickets.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 px-0">
          <Input
            ref={fileInputRef}
            type="file"
            accept=".xlsx"
            disabled={!canImport(user) || importing}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            aria-label="Import Excel file"
            className="text-xs file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-1.5 file:text-xs file:font-medium"
          />
          <Button
            onClick={handleImport}
            disabled={!canImport(user) || importing || !file}
            className="h-9"
            aria-label="Import Excel file"
          >
            <Upload className="size-4" aria-hidden />
            {importing ? "Importing..." : "Import"}
          </Button>
          {!canImport(user) && (
            <p className="text-xs text-destructive">Only ADMIN can import data.</p>
          )}

          {result && (
            <div className="space-y-2 rounded-lg border p-3">
              <p className="flex items-center gap-2 text-sm font-medium text-success-soft-foreground">
                <CheckCircle2 className="size-4" aria-hidden />
                Imported {result.imported} new ticket{result.imported === 1 ? "" : "s"}
                {result.updated > 0 ? " · Updated " + result.updated + " existing" : ""}
              </p>
              <p className="text-sm text-muted-foreground">
                Skipped {result.skipped} rows (empty, sample rows, or already up to date)
              </p>
              {result.errors.length > 0 && (
                <Alert variant="destructive">
                  <AlertTitle>{result.errors.length} problem rows</AlertTitle>
                  <AlertDescription>
                    <ul className="scrollbar-thin max-h-48 list-disc space-y-1 overflow-y-auto pl-4 text-xs">
                      {result.errors.map((err, i) => (
                        <li key={i}>{err}</li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/* -------------------------------- audit log ------------------------------- */

function AuditLogTab() {
  const [inputValue, setInputValue] = useState("");
  const [bugFilter, setBugFilter] = useState<number | undefined>(undefined);
  const [page, setPage] = useState(1);
  const pageSize = 50;

  const logs = useAuditLogs({
    bugReportId: bugFilter,
    page,
    pageSize,
  });

  const applyFilter = () => {
    const parsed = Number(inputValue.trim());
    setBugFilter(inputValue.trim() && Number.isFinite(parsed) ? parsed : undefined);
    setPage(1);
  };

  const data = logs.data;
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <Card className="gap-4 p-4 sm:p-6">
      <CardHeader className="px-0">
        <CardTitle className="text-base">Audit Log</CardTitle>
        <CardDescription>
          Every field change on every ticket, newest first. Filter by ticket No.
          to follow one ticket&apos;s history.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 px-0">
        <div className="flex max-w-sm items-center gap-2">
          <Input
            type="number"
            min={1}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") applyFilter();
            }}
            placeholder="Filter by ticket No."
            aria-label="Filter audit log by ticket number"
          />
          <Button variant="outline" onClick={applyFilter} className="h-9">
            Apply
          </Button>
        </div>

        <div className="overflow-x-auto scrollbar-thin">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-44">Time (ICT)</TableHead>
                <TableHead>Ticket</TableHead>
                <TableHead>Field</TableHead>
                <TableHead>Old → New</TableHead>
                <TableHead>By</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {logs.isLoading && (
                <TableRow>
                  <TableCell colSpan={5} className="py-4 text-center text-sm text-muted-foreground">
                    Loading audit log...
                  </TableCell>
                </TableRow>
              )}
              {!logs.isLoading && (data?.data.length ?? 0) === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="py-6 text-center text-sm text-muted-foreground">
                    No audit entries found.
                  </TableCell>
                </TableRow>
              )}
              {data?.data.map((log, i) => (
                <TableRow
                  key={log.id}
                  style={{ "--i": i } as React.CSSProperties}
                  className="animate-row-in"
                >
                  <TableCell className="w-44 font-mono text-xs whitespace-nowrap">
                    {formatICTSeconds(log.changedAt)}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 font-mono"
                      onClick={() => useUiStore.getState().setSelectedBugId(log.bugReportId)}
                      aria-label={`Open ticket #${log.bugReportId}`}
                    >
                      #{log.bugReportId}
                    </Button>
                  </TableCell>
                  <TableCell className="font-medium">{log.fieldName}</TableCell>
                  <TableCell>
                    <span className="text-xs text-muted-foreground">
                      <del>{log.oldValue ?? "empty"}</del> → {log.newValue ?? "empty"}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className="flex items-center gap-1.5">
                      {log.changedByUser.fullName}
                      <RoleBadge role={log.changedByUser.role} className="text-[10px]" />
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground" aria-live="polite">
            Page {page} of {totalPages} · {total} entries
          </span>
          <Pager
            page={page}
            totalPages={totalPages}
            onPageChange={setPage}
            showPageLabel={false}
            label="audit log page"
          />
        </div>
      </CardContent>
    </Card>
  );
}
