"use client";

/**
 * BITS — inline preview for an uploaded attachment: images open in a lightbox,
 * videos play in place, everything else falls back to a file link.
 */
import { useState } from "react";
import { FileText } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { extensionOf, isImageExtension, isVideoExtension } from "@/lib/attachments";

export function attachmentName(url: string): string {
  try {
    return decodeURIComponent(url.split("/").pop() || url);
  } catch {
    return url;
  }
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
          className="block overflow-hidden rounded-md border bg-muted/40"
        >
          <img src={url} alt={name} loading="lazy" className="max-h-40 w-auto max-w-full object-contain" />
        </button>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="max-h-[92dvh] overflow-auto sm:max-w-4xl">
            <DialogTitle className="truncate text-sm">{name}</DialogTitle>
            <img src={url} alt={name} className="mx-auto max-h-[75dvh] w-auto max-w-full object-contain" />
          </DialogContent>
        </Dialog>
      </>
    );
  }

  if (isVideoExtension(ext)) {
    return (
      <video
        src={url}
        controls
        preload="metadata"
        aria-label={name}
        className="max-h-56 w-full max-w-md rounded-md border bg-black"
      />
    );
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
