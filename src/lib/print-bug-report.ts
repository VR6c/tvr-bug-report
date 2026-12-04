/**
 * BITS — print a ticket as a PDF. Renders a print-styled document in a hidden
 * iframe (images embedded, other attachments listed by name) and opens the
 * browser print dialog, where "Save as PDF" produces the file. Using the
 * browser keeps Khmer/Lao text intact, which bundled PDF fonts cannot do.
 */
import { api } from "@/lib/api-client";
import { attachmentName, extensionOf, isImageExtension } from "@/lib/attachments";
import { formatICTSeconds } from "@/lib/ict";
import {
  ROLE_LABELS,
  TRIAGE_LABELS,
  WORKFLOW_LABELS,
  type BugReportDTO,
  type CommentDTO,
} from "@/lib/types";

const IMAGE_LOAD_TIMEOUT_MS = 30_000;
const COMMENT_FETCH_CONCURRENCY = 5;

export interface BugReportItem {
  bug: BugReportDTO;
  comments: CommentDTO[];
}

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function section(title: string, value: string | null): string {
  if (!value) return "";
  return `<section><h2>${esc(title)}</h2><p>${esc(value)}</p></section>`;
}

function row(label: string, value: string | null | undefined): string {
  return `<tr><th>${esc(label)}</th><td>${esc(value || "—")}</td></tr>`;
}

function attachmentsHtml(urls: string[], origin: string): string {
  const images = urls.filter((u) => isImageExtension(extensionOf(u)));
  const others = urls.filter((u) => !isImageExtension(extensionOf(u)));
  const imageHtml = images
    .map(
      (u) =>
        `<figure><img src="${esc(origin + u)}" alt="${esc(attachmentName(u))}"><figcaption>${esc(attachmentName(u))}</figcaption></figure>`,
    )
    .join("");
  const otherHtml = others.length
    ? `<ul>${others.map((u) => `<li>${esc(attachmentName(u))}</li>`).join("")}</ul>`
    : "";
  return imageHtml + otherHtml;
}

function commentHtml(c: CommentDTO, origin: string): string {
  return `<div class="comment${c.parentId != null ? " reply" : ""}">
    <div class="meta"><strong>${esc(c.author.fullName)}</strong> (${esc(ROLE_LABELS[c.author.role])}) · ${esc(formatICTSeconds(c.createdAt))} ICT</div>
    ${c.body ? `<p>${esc(c.body)}</p>` : ""}
    ${attachmentsHtml(c.attachmentUrls, origin)}
  </div>`;
}

/** Top-level comments oldest first, each followed by its replies. */
function commentsHtml(comments: CommentDTO[], origin: string): string {
  if (comments.length === 0) return "";
  const byTime = [...comments].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const topLevel = byTime.filter((c) => c.parentId == null);
  const ordered = topLevel.flatMap((c) => [c, ...byTime.filter((r) => r.parentId === c.id)]);
  // Replies whose parent is missing still belong in the report.
  const placed = new Set(ordered.map((c) => c.id));
  const orphans = byTime.filter((c) => !placed.has(c.id));
  return `<section><h2>Comments (${comments.length})</h2>${[...ordered, ...orphans]
    .map((c) => commentHtml(c, origin))
    .join("")}</section>`;
}

function reportBodyHtml({ bug, comments }: BugReportItem, origin: string): string {
  const attachments =
    bug.attachmentUrls.length === 0
      ? ""
      : `<section><h2>Attachments</h2>${attachmentsHtml(bug.attachmentUrls, origin)}</section>`;

  return `<article>
  <h1>Ticket #${bug.id}</h1>
  <div class="sub">${esc(bug.feature.name)} · ${esc(bug.screenName)} · ${esc(WORKFLOW_LABELS[bug.workflowStatus])} · ${esc(TRIAGE_LABELS[bug.triageClassification])}</div>
  ${section("Description", bug.issueSummary)}
  ${section("Expected", bug.expectedBehavior)}
  ${section("Actual result", bug.actualResult)}
  ${section("Likely cause", bug.likelyCause)}
  ${section("Fix requirement", bug.fixRequirement)}
  <table>
    ${row("Client", bug.clientName)}
    ${row("App version", bug.appVersion)}
    ${row("Device / OS", bug.deviceOsInfo)}
    ${row("Occurred", `${formatICTSeconds(bug.occurredAt)} ICT`)}
    ${row("Reporter", `${bug.reporter.fullName} (${ROLE_LABELS[bug.reporter.role]})`)}
    ${row("Assignee", bug.assignee?.fullName ?? "Unassigned")}
    ${row("Created", `${formatICTSeconds(bug.createdAt)} ICT`)}
  </table>
  ${attachments}
  ${commentsHtml(comments, origin)}
</article>`;
}

function buildDocumentHtml(items: BugReportItem[], origin: string): string {
  const title = items.length === 1 ? `Ticket #${items[0].bug.id}` : `${items.length} tickets`;
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
  @page { margin: 16mm; }
  body { font: 13px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; color: #111; margin: 0; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  h2 { font-size: 11px; text-transform: uppercase; letter-spacing: .05em; color: #555; margin: 18px 0 4px; }
  p { margin: 0; white-space: pre-line; overflow-wrap: anywhere; }
  .sub { color: #555; margin-bottom: 12px; }
  table { border-collapse: collapse; width: 100%; margin-top: 18px; }
  th, td { text-align: left; vertical-align: top; padding: 4px 8px 4px 0; border-top: 1px solid #ddd; }
  th { width: 140px; color: #555; font-weight: 500; }
  td { overflow-wrap: anywhere; }
  figure { margin: 8px 0 14px; break-inside: avoid; }
  img { max-width: 100%; max-height: 240mm; border: 1px solid #ddd; }
  figcaption { font-size: 11px; color: #666; margin-top: 2px; }
  ul { margin: 4px 0; padding-left: 18px; }
  .comment { border-top: 1px solid #ddd; padding: 8px 0; break-inside: avoid; }
  .comment.reply { margin-left: 24px; }
  article { break-after: page; }
  article:last-child { break-after: auto; }
  .meta { color: #555; font-size: 12px; margin-bottom: 2px; }
</style></head>
<body>
  ${items.map((item) => reportBodyHtml(item, origin)).join("")}
</body></html>`;
}

function waitForImages(doc: Document): Promise<void> {
  const pending = Array.from(doc.images).filter((img) => !img.complete);
  if (pending.length === 0) return Promise.resolve();
  return new Promise((resolve) => {
    let left = pending.length;
    const done = () => {
      if (--left === 0) resolve();
    };
    for (const img of pending) {
      img.addEventListener("load", done, { once: true });
      img.addEventListener("error", done, { once: true });
    }
    setTimeout(resolve, IMAGE_LOAD_TIMEOUT_MS);
  });
}

/** Load each ticket's comments (a few at a time) so the report matches what is live now. */
export async function loadReportItems(bugs: BugReportDTO[]): Promise<BugReportItem[]> {
  const items: BugReportItem[] = [];
  for (let i = 0; i < bugs.length; i += COMMENT_FETCH_CONCURRENCY) {
    const batch = bugs.slice(i, i + COMMENT_FETCH_CONCURRENCY);
    const loaded = await Promise.all(
      batch.map(async (bug) => ({ bug, comments: (await api.listComments(bug.id)).data })),
    );
    items.push(...loaded);
  }
  return items;
}

/** Resolves once the print dialog has been opened (or rejects if it cannot be). */
export function printBugReports(items: BugReportItem[]): Promise<void> {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";

  return new Promise((resolve, reject) => {
    iframe.onload = async () => {
      try {
        const win = iframe.contentWindow;
        if (!win) throw new Error("Print frame unavailable");
        await waitForImages(win.document);
        win.addEventListener("afterprint", () => iframe.remove(), { once: true });
        win.focus();
        win.print();
        resolve();
      } catch (err) {
        iframe.remove();
        reject(err);
      }
    };
    iframe.srcdoc = buildDocumentHtml(items, window.location.origin);
    document.body.appendChild(iframe);
  });
}
