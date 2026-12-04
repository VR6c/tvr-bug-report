/**
 * POST /api/upload — accept a multipart file (max 25 MB), store it in the
 * Neon Object Storage `uploads` bucket with a random UUID name, and return
 * its serving URL. Only allowlisted extensions are accepted and the stored
 * content type comes from the extension, never from the client.
 */
import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { requireUser, serverError } from "@/lib/auth";
import {
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_LABEL,
  UPLOAD_CONTENT_TYPES,
  extensionOf,
  isAllowedUploadExtension,
} from "@/lib/attachments";
import { getUploadsStorage } from "@/lib/storage";
import { limitUser } from "@/lib/rate-limit-db";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const ctx = await requireUser();
    if ("response" in ctx) return ctx.response;
    const limited = await limitUser("upload", ctx.user.id, 60, 10 * 60_000);
    if (limited) return limited;

    // Reject oversized bodies before buffering them (multipart adds small overhead).
    const declared = Number(request.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > MAX_UPLOAD_BYTES + 64 * 1024) {
      return NextResponse.json({ error: `File exceeds the ${MAX_UPLOAD_LABEL} limit` }, { status: 413 });
    }

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: `File exceeds the ${MAX_UPLOAD_LABEL} limit` }, { status: 413 });
    }

    const extension = extensionOf(file.name);
    if (!isAllowedUploadExtension(extension)) {
      return NextResponse.json(
        { error: "Unsupported file type. Allowed: images, videos (MP4, MOV, WEBM), PDF, TXT, LOG, JSON, CSV, ZIP" },
        { status: 415 },
      );
    }
    const fileName = `${randomUUID()}${extension}`;
    const contentType = UPLOAD_CONTENT_TYPES[extension];

    const bytes = new Uint8Array(await file.arrayBuffer());
    await getUploadsStorage().upload(fileName, bytes, { contentType });

    return NextResponse.json({ url: `/api/files/${fileName}` });
  } catch (error) {
    return serverError("POST /api/upload", error);
  }
}
