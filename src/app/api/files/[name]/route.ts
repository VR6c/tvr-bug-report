/**
 * GET /api/files/[name] — serve an uploaded attachment from the Neon Object
 * Storage `uploads` bucket (authenticated users only, path-traversal guarded).
 * Served from the app origin, so it is locked down: type comes from the
 * extension, `nosniff`, a sandboxing CSP, and non-image files download.
 */
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { UPLOAD_CONTENT_TYPES, extensionOf, isInlineExtension } from "@/lib/attachments";
import { FilesError, getUploadsStorage } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  try {
    const ctx = await requireUser();
    if ("response" in ctx) return ctx.response;

    const { name } = await params;
    if (!name || name.includes("/") || name.includes("\\") || name.includes("..")) {
      return NextResponse.json({ error: "Invalid file name" }, { status: 400 });
    }

    let stored;
    try {
      stored = await getUploadsStorage().download(name);
    } catch (error) {
      if (error instanceof FilesError && error.code === "NotFound") {
        return NextResponse.json({ error: "File not found" }, { status: 404 });
      }
      throw error;
    }

    const body = await stored.arrayBuffer();
    const ext = extensionOf(name);
    const contentType = UPLOAD_CONTENT_TYPES[ext] ?? "application/octet-stream";
    const inline = isInlineExtension(ext);
    return new Response(body, {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": inline ? "inline" : `attachment; filename="${name}"`,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (error) {
    console.error("GET /api/files/[name] failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
