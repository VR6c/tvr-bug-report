"use client";

/**
 * BITS — TanStack Query v5 hooks for every API surface.
 * Mutations invalidate related cache keys; failures surface via sonner toasts.
 */
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "./api-client";
import type {
  BugListQuery,
  BugPatchPayload,
  BugReportDTO,
  Role,
} from "./types";

function toastError(err: unknown) {
  toast.error(err instanceof Error ? err.message : "Request failed");
}

/** Stable stringify so identical query params always share one cache entry. */
function stableKey(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value ?? null);
  const sorted = Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b)),
  );
  return JSON.stringify(sorted);
}

/* ---------------------------------- auth ---------------------------------- */

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: () => api.me(),
    retry: false, // 401 is an expected state (not signed in)
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { email: string; password: string }) =>
      api.login(vars.email, vars.password),
    onSuccess: () => {
      // Reset (not just invalidate) so a previously errored/destroyed "me"
      // query is brought back to a clean state and refetched.
      void queryClient.resetQueries({ queryKey: ["me"] });
    },
    onError: toastError,
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.logout(),
    onSuccess: () => {
      // resetQueries (NOT clear): reset brings every query back to its initial
      // state AND notifies mounted observers, so the auth gate in page.tsx
      // flips back to the login screen. clear() destroys query objects while
      // observers stay bound to them, freezing the UI on stale data.
      void queryClient.resetQueries();
    },
    onError: toastError,
  });
}

/* ---------------------------------- bugs ---------------------------------- */

export function useBugs(params: BugListQuery, options?: { enabled?: boolean }) {
  return useQuery({
    enabled: options?.enabled ?? true,
    queryKey: ["bugs", stableKey(params)] as QueryKey,
    queryFn: () => api.listBugs(params),
    placeholderData: keepPreviousData,
  });
}

export function useBug(id: number | null) {
  return useQuery({
    queryKey: ["bug", id],
    queryFn: () => api.getBug(id as number),
    enabled: id != null,
  });
}

export function useComments(bugId: number | null) {
  return useQuery({
    queryKey: ["comments", bugId],
    queryFn: () => api.listComments(bugId as number),
    enabled: bugId != null,
    refetchInterval: 15000,
  });
}

export function useAddComment(bugId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      body: string;
      mentionedUserIds?: number[];
      attachmentUrls?: string[];
      parentId?: number;
    }) =>
      api.addComment(bugId, input.body, input.mentionedUserIds, input.attachmentUrls, input.parentId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["comments", bugId] });
    },
    onError: toastError,
  });
}

export function useDeleteComment(bugId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (commentId: number) => api.deleteComment(bugId, commentId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["comments", bugId] });
    },
    onError: toastError,
  });
}

export function useCreateBug() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: Parameters<typeof api.createBug>[0]) =>
      api.createBug(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bugs"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
      queryClient.invalidateQueries({ queryKey: ["bug-feature-breakdown"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
    onError: toastError,
  });
}

export function usePatchBug() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: number; data: BugPatchPayload }) =>
      api.patchBug(vars.id, vars.data),
    onSuccess: (res, vars) => {
      queryClient.invalidateQueries({ queryKey: ["bugs"] });
      queryClient.invalidateQueries({ queryKey: ["bug", vars.id] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
      queryClient.invalidateQueries({ queryKey: ["bug-feature-breakdown"] });
      queryClient.invalidateQueries({ queryKey: ["audit-logs"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      return res;
    },
    onError: (err, vars) => {
      toastError(err); // e.g. 403 "Field '...' cannot be edited by your role"
      // revert optimistic-looking inline editors by re-syncing with the server
      queryClient.invalidateQueries({ queryKey: ["bug", vars.id] });
      queryClient.invalidateQueries({ queryKey: ["bugs"] });
    },
  });
}

export function useDeleteBug() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.deleteBug(id),
    onSuccess: (_res, id) => {
      queryClient.invalidateQueries({ queryKey: ["bugs"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
      queryClient.invalidateQueries({ queryKey: ["bug-feature-breakdown"] });
      queryClient.invalidateQueries({ queryKey: ["audit-logs"] });
      queryClient.removeQueries({ queryKey: ["bug", id] });
    },
    onError: toastError,
  });
}

/* -------------------------------- features -------------------------------- */

export function useFeatures() {
  return useQuery({ queryKey: ["features"], queryFn: () => api.listFeatures() });
}

/** Per-feature bug aggregates for the "Bug Reports by Feature" view. */
export function useFeatureBreakdown() {
  return useQuery({
    queryKey: ["bug-feature-breakdown"],
    queryFn: () => api.bugsByFeature(),
  });
}

export function useCreateFeature() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => api.createFeature(name),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["features"] });
    },
    onError: toastError,
  });
}

export function useUpdateFeature() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: number; patch: { name?: string; isActive?: boolean } }) =>
      api.updateFeature(vars.id, vars.patch),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["features"] });
      queryClient.invalidateQueries({ queryKey: ["bugs"] }); // feature names appear in rows
    },
    onError: toastError,
  });
}

export function useDeleteFeature() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.deleteFeature(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["features"] });
      queryClient.invalidateQueries({ queryKey: ["bug-feature-breakdown"] });
    },
    onError: toastError,
  });
}

/* ---------------------------------- users --------------------------------- */

export function useUsers(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ["users"],
    queryFn: () => api.listUsers(),
    // keep previous users when the dialog re-opens
    placeholderData: keepPreviousData,
    enabled: options?.enabled ?? true,
  });
}

export function useCreateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: { fullName: string; email: string; password: string; role: Role }) =>
      api.createUser(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: toastError,
  });
}

export function useUpdateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: {
      id: number;
      patch: { fullName?: string; role?: Role; isActive?: boolean };
    }) => api.updateUser(vars.id, vars.patch),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      queryClient.invalidateQueries({ queryKey: ["bugs"] }); // names appear as reporter/assignee
    },
    onError: toastError,
  });
}

export function useDeleteUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.deleteUser(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: toastError,
  });
}

/* ----------------------------- audit / stats ------------------------------ */

export function useAuditLogs(params: {
  bugReportId?: number;
  page: number;
  pageSize: number;
}) {
  return useQuery({
    queryKey: ["audit-logs", stableKey(params)] as QueryKey,
    queryFn: () => api.listAuditLogs(params),
    placeholderData: keepPreviousData,
  });
}

export function useStats() {
  return useQuery({ queryKey: ["stats"], queryFn: () => api.stats() });
}

/* ------------------------------ notifications ----------------------------- */

export function useNotifications() {
  return useQuery({
    queryKey: ["notifications"],
    queryFn: () => api.listNotifications(),
    refetchInterval: 15000,
  });
}

export function useMarkNotificationsRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.markNotificationsRead(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
    onError: toastError,
  });
}

/* Re-exports for convenience of view components. */
export type { BugListQuery, BugPatchPayload, BugReportDTO };
