/**
 * BITS — typed API client.
 * All endpoints are relative (/api/...); auth rides on the httpOnly session cookie,
 * so plain fetch is enough. Errors always arrive as { "error": string }.
 */
import type { SealedLiveQuery } from "@neon/realtime/client";
import type {
  AuditLogDTO,
  BugListQuery,
  BugPatchPayload,
  BugReportDTO,
  CommentDTO,
  FeatureDTO,
  FeatureStatsDTO,
  ImportResultDTO,
  NotificationDTO,
  NotificationLiveRow,
  Paginated,
  Role,
  SessionUser,
  StatsDTO,
  UserDTO,
} from "./types";

type SignedUploadTarget =
  | { method: "PUT"; url: string; headers?: Record<string, string> }
  | { method: "POST"; url: string; fields: Record<string, string> };

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const isForm = typeof FormData !== "undefined" && init?.body instanceof FormData;
  const res = await fetch(path, {
    ...init,
    headers: isForm
      ? init?.headers
      : { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });

  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    // non-JSON body (should not happen for JSON endpoints)
  }

  if (!res.ok) {
    const message =
      (json as { error?: string } | null)?.error ?? `Request failed (${res.status})`;
    throw new ApiError(message, res.status);
  }
  return json as T;
}

/** Build query string, skipping undefined / empty values; numbers are stringified. */
function qs(params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const s = search.toString();
  return s ? `?${s}` : "";
}

function bugQueryString(params: BugListQuery): string {
  return qs({
    search: params.search,
    featureId: params.featureId,
    classification: params.classification,
    status: params.status,
    clientName: params.clientName,
    // dateFrom / dateTo are raw 'YYYY-MM-DD' ICT day strings — sent as-is.
    dateFrom: params.dateFrom,
    dateTo: params.dateTo,
    reporterId: params.reporterId,
    assigneeId: params.assigneeId,
    sortBy: params.sortBy,
    sortOrder: params.sortOrder,
    page: params.page,
    pageSize: params.pageSize,
  });
}

export const api = {
  /* --------------------------------- auth --------------------------------- */
  async login(email: string, password: string) {
    return request<{ user: SessionUser }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
  },
  async logout() {
    return request<{ ok: true }>("/api/auth/logout", { method: "POST" });
  },
  async me() {
    return request<{ user: SessionUser }>("/api/auth/me");
  },

  /* --------------------------------- bugs --------------------------------- */
  async listBugs(params: BugListQuery): Promise<Paginated<BugReportDTO>> {
    return request(`/api/bugs${bugQueryString(params)}`);
  },
  async getBug(id: number) {
    return request<{ bug: BugReportDTO; auditLogs: AuditLogDTO[] }>(
      `/api/bugs/${id}`,
    );
  },
  async listComments(bugId: number) {
    return request<{ data: CommentDTO[] }>(`/api/bugs/${bugId}/comments`);
  },
  async addComment(
    bugId: number,
    body: string,
    mentionedUserIds: number[] = [],
    attachmentUrls: string[] = [],
    parentId?: number,
  ) {
    return request<{ comment: CommentDTO }>(`/api/bugs/${bugId}/comments`, {
      method: "POST",
      body: JSON.stringify({ body, mentionedUserIds, attachmentUrls, parentId }),
    });
  },
  async deleteComment(bugId: number, commentId: number) {
    return request<{ ok: true }>(`/api/bugs/${bugId}/comments/${commentId}`, {
      method: "DELETE",
    });
  },
  /** Per-feature aggregates for the "List Bug Report by Feature" view. */
  async bugsByFeature() {
    return request<{ data: FeatureStatsDTO[] }>("/api/bugs/by-feature");
  },
  async createBug(
    payload: Omit<BugPatchPayload, "triageClassification" | "likelyCause" | "fixRequirement">,
  ) {
    return request<{ bug: BugReportDTO }>("/api/bugs", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  async patchBug(id: number, payload: BugPatchPayload) {
    return request<{ bug: BugReportDTO }>(`/api/bugs/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },
  async deleteBug(id: number) {
    return request<{ ok: true }>(`/api/bugs/${id}`, { method: "DELETE" });
  },

  /* ------------------------------- features ------------------------------- */
  async listFeatures() {
    return request<{ data: FeatureDTO[] }>("/api/features");
  },
  async createFeature(name: string) {
    return request<{ feature: FeatureDTO }>("/api/features", {
      method: "POST",
      body: JSON.stringify({ name }),
    });
  },
  async deleteFeature(id: number) {
    return request<{ ok: true }>(`/api/features/${id}`, { method: "DELETE" });
  },

  async updateFeature(id: number, patch: { name?: string; isActive?: boolean }) {
    return request<{ feature: FeatureDTO }>(`/api/features/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },

  /* --------------------------------- users -------------------------------- */
  /**
   * ADMIN receives full UserDTO[]; other roles receive active-only
   * { id, fullName, role } entries — only id/fullName/role may be relied on there.
   */
  async listUsers() {
    return request<{ data: UserDTO[] }>("/api/users");
  },
  async createUser(payload: {
    fullName: string;
    email: string;
    password: string;
    role: Role;
  }) {
    return request<{ user: UserDTO }>("/api/users", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  async deleteUser(id: number) {
    return request<{ ok: true }>(`/api/users/${id}`, { method: "DELETE" });
  },

  async updateUser(
    id: number,
    patch: { fullName?: string; role?: Role; isActive?: boolean },
  ) {
    return request<{ user: UserDTO }>(`/api/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },

  /* ------------------------------ audit / stats ---------------------------- */
  async listAuditLogs(params: {
    bugReportId?: number;
    page?: number;
    pageSize?: number;
  }): Promise<Paginated<AuditLogDTO>> {
    return request(
      `/api/audit-logs${qs({
        bugReportId: params.bugReportId,
        page: params.page,
        pageSize: params.pageSize,
      })}`,
    );
  },
  async stats() {
    return request<StatsDTO>("/api/stats");
  },

  /* ----------------------------- notifications ----------------------------- */
  async listNotifications() {
    return request<{ data: NotificationDTO[]; unreadCount: number }>(
      "/api/notifications",
    );
  },
  async sealNotificationsLive() {
    return request<SealedLiveQuery<NotificationLiveRow>>("/api/notifications/live");
  },
  async markNotificationsRead() {
    return request<{ ok: true }>("/api/notifications/read", { method: "POST" });
  },

  /* -------------------------------- uploads -------------------------------- */
  /** Direct-to-storage upload via a presigned target; falls back to the proxy route. */
  async uploadFile(file: File) {
    let signed: { url: string; upload: SignedUploadTarget };
    try {
      signed = await request<{ url: string; upload: SignedUploadTarget }>("/api/upload/sign", {
        method: "POST",
        body: JSON.stringify({ fileName: file.name, size: file.size }),
      });
    } catch (err) {
      if (!(err instanceof ApiError) || err.status !== 501) throw err;
      const form = new FormData();
      form.set("file", file);
      return request<{ url: string }>("/api/upload", { method: "POST", body: form });
    }

    const { upload } = signed;
    let res: Response;
    try {
      if (upload.method === "POST") {
        const form = new FormData();
        for (const [k, v] of Object.entries(upload.fields)) form.set(k, v);
        form.set("file", file); // S3 requires the file to be the last field
        res = await fetch(upload.url, { method: "POST", body: form });
      } else {
        res = await fetch(upload.url, { method: "PUT", headers: upload.headers, body: file });
      }
    } catch {
      throw new ApiError("Upload failed. Check your connection and try again.", 0);
    }
    if (!res.ok) {
      throw new ApiError(
        res.status === 403 ? "Upload was rejected (file too large or link expired)." : `Upload failed (${res.status})`,
        res.status,
      );
    }
    return { url: signed.url };
  },

  /* ----------------------------- import / export --------------------------- */
  /** Binary .xlsx download (ADMIN / PRODUCT_QA). Throws ApiError on JSON error bodies. */
  async exportBugs(params: BugListQuery): Promise<Blob> {
    const res = await fetch(`/api/export${bugQueryString(params)}`);
    if (!res.ok) {
      let message = `Request failed (${res.status})`;
      try {
        const json = (await res.json()) as { error?: string } | null;
        if (json?.error) message = json.error;
      } catch {
        // not JSON
      }
      throw new ApiError(message, res.status);
    }
    return res.blob();
  },
  async importExcel(file: File): Promise<ImportResultDTO> {
    const form = new FormData();
    form.set("file", file);
    return request<ImportResultDTO>("/api/import", { method: "POST", body: form });
  },
};
