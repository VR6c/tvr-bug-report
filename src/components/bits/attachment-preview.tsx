"use client";

/**
 * BITS — inline preview for an uploaded attachment: images open in a lightbox,
 * videos play in place, everything else falls back to a file link.
 */
import { useEffect, useRef, useState } from "react";
import { FileText, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { extensionOf, isImageExtension, isVideoExtension } from "@/lib/attachments";

export function attachmentName(url: string): string {
  try {
    return decodeURIComponent(url.split("/").pop() || url);
  } catch {
    return url;
  }
}

/** Pulsing placeholder with a spinner, shown over media until it has loaded. */
function LoadingOverlay() {
  return (
    <span aria-hidden className="absolute inset-0 flex animate-pulse items-center justify-center bg-muted">
      <Loader2 className="size-5 animate-spin text-muted-foreground" />
    </span>
  );
}

function LoadedImage({ src, alt, className }: { src: string; alt: string; className: string }) {
  const ref = useRef<HTMLImageElement>(null);
  const [loaded, setLoaded] = useState(false);
  // Cached images can finish before React attaches onLoad.
  useEffect(() => {
    if (ref.current?.complete) setLoaded(true);
  }, []);
  return (
    <span className={cn("relative block", !loaded && "min-h-24 min-w-32")}>
      {!loaded && <LoadingOverlay />}
      <img
        ref={ref}
        src={src}
        alt={alt}
        loading="lazy"
        onLoad={() => setLoaded(true)}
        onError={() => setLoaded(true)}
        className={cn(className, "transition-opacity duration-300", loaded ? "opacity-100" : "opacity-0")}
      />
    </span>
  );
}

function LoadedVideo({ src, name }: { src: string; name: string }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <div className={cn("relative w-full max-w-md overflow-hidden rounded-md border bg-black", !loaded && "h-40")}>
      {!loaded && <LoadingOverlay />}
      <video
        src={src}
        controls
        preload="metadata"
        aria-label={name}
        onLoadedData={() => setLoaded(true)}
        onError={() => setLoaded(true)}
        className={cn("max-h-56 w-full transition-opacity duration-300", loaded ? "opacity-100" : "opacity-0")}
      />
    </div>
  );
}

export function AttachmentPreview({ url }: { url: string }) {
  const [open, setOpen] = useState(false);
  const name = attachmentName(url);
  const ext = extensionOf(name);

  if (isImageExtension(ext)) {
    return (
      <>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`Preview ${name}`}
          className="block w-fit max-w-full overflow-hidden rounded-md border bg-muted/40"
        >
          <LoadedImage src={url} alt={name} className="max-h-40 w-auto max-w-full object-contain" />
        </button>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="max-h-[92dvh] overflow-auto sm:max-w-4xl">
            <DialogTitle className="truncate text-sm">{name}</DialogTitle>
            <LoadedImage src={url} alt={name} className="mx-auto max-h-[75dvh] w-auto max-w-full object-contain" />
          </DialogContent>
        </Dialog>
      </>
    );
  }

  if (isVideoExtension(ext)) {
    return <LoadedVideo src={url} name={name} />;
  }

  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="inline-flex max-w-full items-center gap-1.5 text-primary underline-offset-2 hover:underline"
    >
      <FileText className="size-3.5 shrink-0" aria-hidden />
      <span className="truncate">{name}</span>
    </a>
  );
}

const TEXT_PREVIEW_BYTES = 20_000;
const TEXT_EXTENSIONS = new Set([".txt", ".log", ".json", ".csv"]);

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/**
 * Preview dialog for a file the user just attached. `src` is a local blob URL
 * (or a server URL for already-saved attachments); `file` is present only for
 * fresh uploads, which unlocks PDF and text previews.
 */
export function FilePreviewDialog({
  open,
  onOpenChange,
  src,
  name,
  file,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  src: string;
  name: string;
  file?: File;
}) {
  const ext = extensionOf(name);
  const isText = TEXT_EXTENSIONS.has(ext);
  const isPdf = ext === ".pdf";
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !isText) return;
    let cancelled = false;
    const load = file ? file.slice(0, TEXT_PREVIEW_BYTES).text() : fetch(src).then((r) => r.text());
    load
      .then((t) => !cancelled && setText(t.slice(0, TEXT_PREVIEW_BYTES)))
      .catch(() => !cancelled && setText("Could not load a preview of this file."));
    return () => {
      cancelled = true;
    };
  }, [open, isText, file, src]);

  let body: React.ReactNode;
  if (isImageExtension(ext)) {
    body = <img src={src} alt={name} className="mx-auto max-h-[70dvh] w-auto max-w-full object-contain" />;
  } else if (isVideoExtension(ext)) {
    body = <video src={src} controls autoPlay className="mx-auto max-h-[70dvh] w-full rounded-md bg-black" />;
  } else if (isPdf && file) {
    body = <iframe src={src} title={name} className="h-[70dvh] w-full rounded-md border" />;
  } else if (isText) {
    body = (
      <pre className="max-h-[70dvh] overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/40 p-3 text-xs">
        {text ?? "Loading…"}
      </pre>
    );
  } else {
    body = (
      <div className="flex flex-col items-center gap-2 rounded-md border bg-muted/40 p-8 text-sm text-muted-foreground">
        <FileText className="size-8" aria-hidden />
        <span>No preview available for this file type.</span>
        {file && <span className="text-xs">{formatBytes(file.size)}</span>}
        <a href={src} download={name} target="_blank" rel="noreferrer" className="text-primary hover:underline">
          Open / download
        </a>
      </div>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-auto sm:max-w-4xl">
        <DialogTitle className="truncate pr-6 text-sm">
          {name}
          {file && <span className="ml-2 font-normal text-muted-foreground">{formatBytes(file.size)}</span>}
        </DialogTitle>
        {body}
      </DialogContent>
    </Dialog>
  );
}
