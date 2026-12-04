/**
 * POST /api/upload/sign — mint a short-lived presigned upload target so the
 * browser sends the file straight to the Neon Object Storage `uploads` bucket
 * (bypassing the function body-size limit). The server picks the random key,
 * and binds the content type (from the extension) and the max size into the
 * signature, so the client can't upload anything this route wouldn't allow.
 */
import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, serverError } from "@/lib/auth";
import {
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_LABEL,
  UPLOAD_CONTENT_TYPES,
  extensionOf,
  isAllowedUploadExtension,
} from "@/lib/attachments";
import { FilesError, getUploadsStorage } from "@/lib/storage";
import { limitUser } from "@/lib/rate-limit-db";

export const dynamic = "force-dynamic";

const SIGN_EXPIRES_IN_SECONDS = 300;

const signSchema = z.object({
  fileName: z.string().min(1).max(255),
  size: z.number().int().positive(),
});

export async function POST(request: Request) {
  try {
    const ctx = await requireUser();
    if ("response" in ctx) return ctx.response;
    const limited = await limitUser("upload", ctx.user.id, 60, 10 * 60_000);
    if (limited) return limited;

    let raw: unknown;
    try {
      raw = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    const parsed = signSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: "fileName and size are required" }, { status: 400 });
    }
    const { fileName, size } = parsed.data;

    if (size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: `File exceeds the ${MAX_UPLOAD_LABEL} limit` }, { status: 413 });
    }
    const extension = extensionOf(fileName);
    if (!isAllowedUploadExtension(extension)) {
      return NextResponse.json(
        { error: "Unsupported file type. Allowed: images, videos (MP4, MOV, WEBM), PDF, TXT, LOG, JSON, CSV, ZIP" },
        { status: 415 },
      );
    }

    const key = `${randomUUID()}${extension}`;
    let upload;
    try {
      upload = await getUploadsStorage().signedUploadUrl(key, {
        expiresIn: SIGN_EXPIRES_IN_SECONDS,
        contentType: UPLOAD_CONTENT_TYPES[extension],
        maxSize: MAX_UPLOAD_BYTES,
      });
    } catch (error) {
      if (error instanceof FilesError) {
        // Storage can't mint direct uploads — the client falls back to /api/upload.
        return NextResponse.json({ error: "Direct upload is not available" }, { status: 501 });
      }
      throw error;
    }

    return NextResponse.json({ url: `/api/files/${key}`, upload });
  } catch (error) {
    return serverError("POST /api/upload/sign", error);
  }
}
