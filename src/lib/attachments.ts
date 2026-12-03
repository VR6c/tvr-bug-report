/**
 * BITS — attachment policy shared by upload, download, bug routes and the UI.
 * Only these types may be uploaded; the server decides the content type from
 * the extension and never trusts the one the client sent.
 */
import { z } from "zod";

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const MAX_UPLOAD_LABEL = "25 MB";

export const UPLOAD_CONTENT_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
  ".txt": "text/plain",
  ".log": "text/plain",
  ".json": "application/json",
  ".zip": "application/zip",
  ".csv": "text/csv",
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
};

const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp"]);
const VIDEO_EXTENSIONS = new Set([".mp4", ".mov", ".webm"]);

/** Image and video types are safe to render inline; everything else downloads. */
const INLINE_EXTENSIONS = new Set([...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS]);

/** Value for <input accept>, derived from the allowlist so inputs cannot drift from the server. */
export const UPLOAD_ACCEPT = Object.keys(UPLOAD_CONTENT_TYPES).join(",");

export function extensionOf(fileName: string): string {
  const match = fileName.match(/\.[A-Za-z0-9]{1,8}$/);
  return match ? match[0].toLowerCase() : "";
}

export function isAllowedUploadExtension(ext: string): boolean {
  return Object.prototype.hasOwnProperty.call(UPLOAD_CONTENT_TYPES, ext);
}

export function isImageExtension(ext: string): boolean {
  return IMAGE_EXTENSIONS.has(ext);
}

export function isVideoExtension(ext: string): boolean {
  return VIDEO_EXTENSIONS.has(ext);
}

export function isInlineExtension(ext: string): boolean {
  return INLINE_EXTENSIONS.has(ext);
}

/** Matches exactly what POST /api/upload returns. */
const ATTACHMENT_URL_PATTERN = /^\/api\/files\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]{1,8}$/i;

export function isSafeAttachmentUrl(url: string): boolean {
  return ATTACHMENT_URL_PATTERN.test(url) && isAllowedUploadExtension(extensionOf(url));
}

const attachmentUrlSchema = z
  .string()
  .refine(isSafeAttachmentUrl, "Attachment must be an uploaded file");

export const attachmentUrlsSchema = z.array(attachmentUrlSchema).max(20, "At most 20 attachments");

export const COMMENT_MAX_ATTACHMENTS = 5;

export const commentAttachmentUrlsSchema = z
  .array(attachmentUrlSchema)
  .max(COMMENT_MAX_ATTACHMENTS, `At most ${COMMENT_MAX_ATTACHMENTS} attachments per comment`);

/** A comment needs text or at least one attachment. */
export function hasCommentContent(body: string, attachmentUrls: string[]): boolean {
  return body.trim().length > 0 || attachmentUrls.length > 0;
}

/** Display name for an attachment URL: its last path segment, decoded. */
export function attachmentName(url: string): string {
  try {
    return decodeURIComponent(url.split("/").pop() || url);
  } catch {
    return url;
  }
}
