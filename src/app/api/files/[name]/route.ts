/**
 * GET /api/files/[name] — serve an uploaded attachment from the Neon Object
 * Storage `uploads` bucket (authenticated users only, path-traversal guarded).
 * Served from the app origin, so it is locked down: type comes from the
 * extension, `nosniff`, a sandboxing CSP, and only images/videos render inline
 * (videos honour Range requests so they can seek).
 */
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { UPLOAD_CONTENT_TYPES, extensionOf, isInlineExtension, isVideoExtension } from "@/lib/attachments";
import { FilesError, getUploadsStorage } from "@/lib/storage";

export const dynamic = "force-dynamic";

// Vercel caps a function response body at 4.5 MB, so ranges are served in
// chunks below that; browsers just follow up with the next Range request.
const MAX_RANGE_BYTES = 4 * 1024 * 1024;

export async function GET(request: Request, { params }: { params: Promise<{ name: string }> }) {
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
    const headers: Record<string, string> = {
        "Content-Type": contentType,
        "Content-Disposition": inline ? "inline" : `attachment; filename="${name}"`,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": isVideoExtension(ext)
          ? "default-src 'none'; media-src 'self'; sandbox"
          : "default-src 'none'; sandbox",
        "Cache-Control": "private, max-age=3600",
        "Accept-Ranges": "bytes",
    };

    const range = request.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
    if (range && (range[1] || range[2])) {
      const total = body.byteLength;
      const start = range[1] ? Number(range[1]) : Math.max(total - Number(range[2]), 0);
      const requestedEnd = range[1] && range[2] ? Math.min(Number(range[2]), total - 1) : total - 1;
      const end = Math.min(requestedEnd, start + MAX_RANGE_BYTES - 1);
      if (start >= total || start > requestedEnd) {
        return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
      }
      return new Response(body.slice(start, end + 1), {
        status: 206,
        headers: {
          ...headers,
          "Content-Range": `bytes ${start}-${end}/${total}`,
          "Content-Length": String(end - start + 1),
        },
      });
    }
    return new Response(body, { headers });
  } catch (error) {
    console.error("GET /api/files/[name] failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
