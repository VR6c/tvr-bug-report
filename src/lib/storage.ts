/**
 * BITS — Neon Object Storage client for bug attachments (`uploads` bucket).
 */
import { Files, FilesError } from "files-sdk";
import { neon } from "files-sdk/neon";

const globalForStorage = globalThis as unknown as {
  uploadsStorage: Files | undefined;
};

/** Lazily initialize and reuse the `uploads` bucket Files SDK client. */
export function getUploadsStorage(): Files {
  if (!globalForStorage.uploadsStorage) {
    // Lazily constructed so `next build` doesn't require S3 env vars at import time.
    globalForStorage.uploadsStorage = new Files({
      adapter: neon({ bucket: "uploads" }),
    });
  }
  return globalForStorage.uploadsStorage;
}

export { FilesError };
