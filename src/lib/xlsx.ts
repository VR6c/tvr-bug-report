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
  TRIAGE_LABELS,
  WORKFLOW_LABELS,
  XLSX_COLUMNS,
  type TriageClassification,
  type WorkflowStatus,
} from "./types";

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
  TRIAGE: 7,
  LIKELY_CAUSE: 8,
  FIX_REQUIREMENT: 9,
  WORKFLOW: 10,
  CLIENT_NAME: 11,
  APP_VERSION: 12,
  DEVICE_OS: 13,
  OCCURRED_AT: 14,
  REPORTER: 15,
  ASSIGNEE: 16,
  CREATED_AT: 17,
} as const;

/** Sensible column widths, index 0 = column "A" (No.). */
export const XLSX_COLUMN_WIDTHS: number[] = [
  6,  // No.
  14, // Feature
  32, // Screen (Portal)
  46, // Issue
  46, // Expected
  46, // Result
  15, // Bug or by design
  46, // Likely cause
  46, // Fix requirement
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
  XLSX_COL.LIKELY_CAUSE,
  XLSX_COL.FIX_REQUIREMENT,
];

/* --------------------- FR-04.1 header color coding ------------------------ */

const HEADER_BLUE = "FF4472C4"; // Reporter submission group: No. -> Result (cols 1-6)
const HEADER_GREEN = "FF70AD47"; // Triage & engineering group: Bug or by design -> Fix requirement (cols 7-9)
const HEADER_GRAY = "FF595959"; // Neutral workflow / metadata group (cols 10-17)

/** Header fill color (ARGB) for a 1-based column number. */
export function headerFillArgb(columnNumber: number): string {
  if (columnNumber <= 6) return HEADER_BLUE;
  if (columnNumber <= 9) return HEADER_GREEN;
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
  triageClassification: string;
  likelyCause: string | null;
  fixRequirement: string | null;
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
 * Enum values are rendered with the user-facing labels ("Pending Triage",
 * "Ready for QA", ...). Timestamps are rendered as ICT (UTC+7) strings (NFR-04).
 */
export function bugReportToRow(bug: BugReportRowSource): string[] {
  return [
    String(bug.id),
    bug.feature?.name ?? "",
    bug.screenName ?? "",
    bug.issueSummary ?? "",
    bug.expectedBehavior ?? "",
    bug.actualResult ?? "",
    TRIAGE_LABELS[bug.triageClassification as TriageClassification] ?? bug.triageClassification,
    bug.likelyCause ?? "",
    bug.fixRequirement ?? "",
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
