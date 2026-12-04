/**
 * BITS — shared Excel workbook helpers for the export/import feature (FR-04.3).
 *
 * Single source of truth for:
 *  - worksheet name + column layout (mirrors XLSX_COLUMNS from @/lib/types)
 *  - FR-04.1 header color coding (blue / green / gray groups)
 *  - cell value extraction (rich text / formula aware) used by the importer
 *  - row mapping from a BugReport record to the flat .xlsx row
 */
import ExcelJS from "exceljs";
import { formatICT } from "./ict";
import {
  WORKFLOW_LABELS,
  XLSX_COLUMNS,
  type WorkflowStatus,
} from "./types";
import { attachmentName, extensionOf } from "./attachments";

/* ------------------------------- Constants -------------------------------- */

/** Name of the single worksheet produced by the export (and preferred by the import). */
export const BUG_REPORT_SHEET_NAME = "Bug report";

/** Columns the importer treats as mandatory (SRS FR-04.3). */
export const REQUIRED_IMPORT_COLUMNS = ["Feature", "Issue", "Expected", "Result"] as const;

/** 1-based column numbers in XLSX_COLUMNS order. */
export const XLSX_COL = {
  NO: 1,
  FEATURE: 2,
  SCREEN: 3,
  ISSUE: 4,
  EXPECTED: 5,
  RESULT: 6,
  ATTACHMENTS: 7,
  ATTACHMENT_PREVIEW: 8,
  WORKFLOW: 9,
  CLIENT_NAME: 10,
  APP_VERSION: 11,
  DEVICE_OS: 12,
  OCCURRED_AT: 13,
  REPORTER: 14,
  ASSIGNEE: 15,
  CREATED_AT: 16,
} as const;

/** Sensible column widths, index 0 = column "A" (No.). */
export const XLSX_COLUMN_WIDTHS: number[] = [
  6,  // No.
  14, // Feature
  32, // Screen
  46, // Issue
  46, // Expected
  46, // Result
  30, // Attachments
  60, // Attachment Preview
  15, // Workflow Status
  16, // Client Name
  11, // App Version
  22, // Device / OS
  18, // Occurred At (UTC+7)
  20, // Reporter
  20, // Assignee
  18, // Created At (UTC+7)
];

/** Data columns rendered with wrapText (long free-text fields). */
export const WRAP_TEXT_COLUMNS: number[] = [
  XLSX_COL.ISSUE,
  XLSX_COL.EXPECTED,
  XLSX_COL.RESULT,
  XLSX_COL.ATTACHMENTS,
];

/* --------------------- FR-04.1 header color coding ------------------------ */

const HEADER_BLUE = "FF4472C4"; // Reporter submission group: No. -> Result (cols 1-6)
const HEADER_GREEN = "FF70AD47"; // Attachment group: Attachments -> Attachment Preview (cols 7-8)
const HEADER_GRAY = "FF595959"; // Neutral workflow / metadata group (cols 9-16)

/** Header fill color (ARGB) for a 1-based column number. */
export function headerFillArgb(columnNumber: number): string {
  if (columnNumber <= 6) return HEADER_BLUE;
  if (columnNumber <= 8) return HEADER_GREEN;
  return HEADER_GRAY;
}

/* ----------------------------- Text utilities ----------------------------- */

/**
 * Normalize a header string for matching: trim, lowercase, collapse internal
 * whitespace. Used for tolerant header detection on import.
 */
export function normalizeHeaderText(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Flatten an ExcelJS cell value into a trimmed human-readable string.
 * Handles rich text objects, hyperlink objects, formula results and Dates.
 * Returns null for empty / unrepresentable values.
 */
export function extractCellText(value: ExcelJS.CellValue): string | null {
  if (value === null || value === undefined) return null;

  let text: string | null;
  if (value instanceof Date) {
    text = value.toISOString();
  } else if (typeof value === "object") {
    const obj = value as unknown as Record<string, unknown>;
    if (Array.isArray(obj.richText)) {
      // Rich text: concatenate the styled fragments.
      text = (obj.richText as Array<{ text?: string }>).map((part) => part.text ?? "").join("");
    } else if ("hyperlink" in obj) {
      text = typeof obj.text === "string" ? obj.text : null;
    } else if ("formula" in obj) {
      // Formula cell: use the cached result.
      text = extractCellText(obj.result as ExcelJS.CellValue);
    } else if ("error" in obj) {
      // Formula error value: nothing usable.
      text = null;
    } else {
      text = null;
    }
  } else {
    text = String(value);
  }

  const trimmed = (text ?? "").trim();
  return trimmed.length > 0 ? trimmed : null;
}

/* ----------------------------- Row mapping -------------------------------- */

/**
 * Minimal projection of a BugReport (with relations) needed to render one
 * spreadsheet row. Matches what findMany({ include: { feature, reporter,
 * assignee } }) returns for the fields we export.
 */
export interface BugReportRowSource {
  id: number;
  feature: { name: string } | null;
  screenName: string;
  issueSummary: string;
  expectedBehavior: string;
  actualResult: string;
  attachmentUrls: string[];
  workflowStatus: string;
  clientName: string | null;
  appVersion: string | null;
  deviceOsInfo: string | null;
  occurredAt: Date;
  reporter: { fullName: string } | null;
  assignee: { fullName: string } | null;
  createdAt: Date;
}

/**
 * Map a BugReport record to the flat cell values array in XLSX_COLUMNS order.
 * Attachments are listed by file name (the preview cell is filled
 * separately with embedded images). Enum values are rendered with the
 * user-facing labels ("Ready for QA", ...). Timestamps are rendered as ICT (UTC+7) strings (NFR-04).
 */
export function bugReportToRow(bug: BugReportRowSource): string[] {
  return [
    String(bug.id),
    bug.feature?.name ?? "",
    bug.screenName ?? "",
    bug.issueSummary ?? "",
    bug.expectedBehavior ?? "",
    bug.actualResult ?? "",
    bug.attachmentUrls.map(attachmentName).join("\n"),
    "",
    WORKFLOW_LABELS[bug.workflowStatus as WorkflowStatus] ?? bug.workflowStatus,
    bug.clientName ?? "",
    bug.appVersion ?? "",
    bug.deviceOsInfo ?? "",
    formatICT(bug.occurredAt),
    bug.reporter?.fullName ?? "",
    bug.assignee?.fullName ?? "",
    formatICT(bug.createdAt),
  ];
}

/* ------------------------------ Styling ----------------------------------- */

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin" },
  left: { style: "thin" },
  bottom: { style: "thin" },
  right: { style: "thin" },
};

/**
 * Style row 1 as the FR-04.1 header: color-coded fills per column group,
 * white bold font, centered, height 22, thin borders.
 */
export function styleHeaderRow(sheet: ExcelJS.Worksheet): void {
  const row = sheet.getRow(1);
  row.height = 22;
  for (let col = 1; col <= XLSX_COLUMNS.length; col++) {
    const cell = row.getCell(col);
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: headerFillArgb(col) },
    };
    cell.font = { bold: true, size: 11, color: { argb: "FFFFFFFF" } };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = THIN_BORDER;
  }
}

/** Style a data row: thin borders, top vertical alignment, wrapText on long text columns. */
export function styleDataRow(row: ExcelJS.Row): void {
  for (let col = 1; col <= XLSX_COLUMNS.length; col++) {
    const cell = row.getCell(col);
    cell.border = THIN_BORDER;
    cell.alignment = { vertical: "top", wrapText: WRAP_TEXT_COLUMNS.includes(col) };
  }
}

/**
 * Apply sheet-level presentation: fixed column widths, frozen header row,
 * auto filter across the header range.
 */
export function configureSheet(sheet: ExcelJS.Worksheet): void {
  XLSX_COLUMN_WIDTHS.forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
  // Freeze the header row so it stays visible while scrolling.
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  // Filter dropdowns on every header cell.
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: XLSX_COLUMNS.length },
  };
}

/* --------------------------- Attachment previews --------------------------- */

/** Image types ExcelJS can embed, keyed by file extension. */
const EMBEDDABLE_IMAGES: Record<string, "png" | "jpeg" | "gif"> = {
  ".png": "png",
  ".jpg": "jpeg",
  ".jpeg": "jpeg",
  ".gif": "gif",
};

const PREVIEW_HEIGHT_PX = 90;
const PREVIEW_GAP_PX = 6;
const MAX_PREVIEWS_PER_ROW = 3;
const MAX_PREVIEW_BYTES = 5 * 1024 * 1024;

/** Read pixel dimensions from a PNG / GIF / JPEG header; null when unreadable. */
function imageSize(buf: Buffer): { width: number; height: number } | null {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (buf.length > 10 && buf.toString("ascii", 0, 3) === "GIF") {
    return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
  }
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buf.length) {
      if (buf[offset] !== 0xff) return null;
      const marker = buf[offset + 1];
      // SOF0..SOF15 except DHT (C4), JPG (C8) and DAC (CC) carry the frame size.
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { height: buf.readUInt16BE(offset + 5), width: buf.readUInt16BE(offset + 7) };
      }
      offset += 2 + buf.readUInt16BE(offset + 2);
    }
  }
  return null;
}

/**
 * Embed up to MAX_PREVIEWS_PER_ROW image attachments side by side in the
 * "Attachment Preview" cell of `rowNumber`, growing the row to fit. Files that
 * are not embeddable images, too large, or fail to download are skipped (they
 * still appear by name in the Attachments column).
 */
export async function embedAttachmentPreviews(
  workbook: ExcelJS.Workbook,
  sheet: ExcelJS.Worksheet,
  rowNumber: number,
  urls: string[],
  load: (fileName: string) => Promise<Buffer>,
): Promise<void> {
  const images = urls.filter((url) => extensionOf(url) in EMBEDDABLE_IMAGES);
  let left = 0;
  let placed = 0;
  for (const url of images) {
    if (placed >= MAX_PREVIEWS_PER_ROW) break;
    try {
      const data = await load(url.split("/").pop() ?? "");
      if (data.length > MAX_PREVIEW_BYTES) continue;
      const size = imageSize(data);
      if (!size || size.height === 0) continue;
      const width = Math.round((size.width / size.height) * PREVIEW_HEIGHT_PX);
      const imageId = workbook.addImage({
        // ExcelJS types its buffer as the legacy Node Buffer.
        buffer: data as unknown as ExcelJS.Buffer,
        extension: EMBEDDABLE_IMAGES[extensionOf(url)],
      });
      sheet.addImage(imageId, {
        // Column index is 0-based; offsets in pixels via fractional col/row.
        tl: { col: XLSX_COL.ATTACHMENT_PREVIEW - 1 + left / (XLSX_COLUMN_WIDTHS[XLSX_COL.ATTACHMENT_PREVIEW - 1] * 7), row: rowNumber - 1 + 0.03 },
        ext: { width, height: PREVIEW_HEIGHT_PX },
        editAs: "oneCell",
      });
      left += width + PREVIEW_GAP_PX;
      placed++;
    } catch {
      // Missing or unreadable file: leave it out of the preview.
    }
  }
  if (placed > 0) {
    // Row height is in points (1px = 0.75pt).
    sheet.getRow(rowNumber).height = Math.max(
      sheet.getRow(rowNumber).height ?? 0,
      (PREVIEW_HEIGHT_PX + 8) * 0.75,
    );
  }
}
