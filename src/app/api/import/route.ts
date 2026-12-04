/**
 * BITS — POST /api/import (FR-04.3)
 *
 * Accepts a legacy .xlsx upload (the shared 17-column layout) and creates
 * bug reports from it. Roles: ADMIN only. Row rules per SRS:
 *   - empty rows and sample ("e.g. ...") rows are skipped silently
 *   - rows missing any of Feature / Issue / Expected / Result produce row errors
 *   - unrecognized enum text defaults (PENDING / NEW) with a row warning
 *   - occurred dates are interpreted as ICT (UTC+7) wall-clock strings
 * Upsert semantics: when the row's "No." matches an existing ticket id, that
 * ticket is UPDATED in place and every changed field is appended to the
 * immutable audit trail (NFR-02). Rows without a matching No. are created
 * (the DB autoincrement id is assigned automatically), so exporting and
 * re-importing the same grid is idempotent.
 */
import ExcelJS from "exceljs";
import type { Prisma } from "@prisma/client";
import type { Row } from "exceljs";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { ictWallClockToUtc, formatICT } from "@/lib/ict";
import {
  TRIAGE_LABELS,
  WORKFLOW_LABELS,
  type TriageClassification,
  type WorkflowStatus,
} from "@/lib/types";
import {
  REQUIRED_IMPORT_COLUMNS,
  extractCellText,
  normalizeHeaderText,
} from "@/lib/xlsx";
import { limitUser } from "@/lib/rate-limit-db";

export const dynamic = "force-dynamic";

const MAX_IMPORT_ROWS = 10000;

/* -------------------- Enum text -> enum value mappings -------------------- */

const TRIAGE_TEXT_MAP: Record<string, TriageClassification> = {
  "pending": "PENDING",
  "pending triage": "PENDING",
  "bug": "BUG",
  "by design": "BY_DESIGN",
  "bydesign": "BY_DESIGN",
  "by_design": "BY_DESIGN",
  "need info": "NEED_INFO",
  "needinfo": "NEED_INFO",
  "need_info": "NEED_INFO",
};

const WORKFLOW_TEXT_MAP: Record<string, WorkflowStatus> = {
  "block": "BLOCK",
  "blocked": "BLOCK",
  "feedback": "FEEDBACK",
  "new": "FEEDBACK",
  "triaged": "FEEDBACK",
  "in progress": "IN_PROGRESS",
  "in_progress": "IN_PROGRESS",
  "ready for qa": "READY_FOR_QA",
  "ready_for_qa": "READY_FOR_QA",
  "done development": "DONE_DEVELOPMENT",
  "done_development": "DONE_DEVELOPMENT",
  "done uat": "DONE_UAT",
  "done_uat": "DONE_UAT",
  "done production": "DONE_PRODUCTION",
  "done_production": "DONE_PRODUCTION",
  "closed": "DONE_PRODUCTION",
};

/**
 * Map a cell's normalized text to an enum value; unknown non-empty text
 * falls back with a row warning (the original trimmed text is reported).
 */
function parseEnumText<T extends string>(
  map: Record<string, T>,
  raw: string | null,
  fallback: T,
  buildWarning: (value: string) => string,
): { value: T; warning: string | null } {
  if (!raw) return { value: fallback, warning: null };
  const mapped = map[normalizeHeaderText(raw)];
  if (mapped) return { value: mapped, warning: null };
  return { value: fallback, warning: buildWarning(raw) };
}

/**
 * Parse the "Occurred At (UTC+7)" cell.
 *  - JS Date: its UTC components are the ICT wall-clock (ExcelJS serializes
 *    dates as UTC instants of the entered wall-clock) -> re-convert to UTC.
 *  - String 'YYYY-MM-DD[ T]HH(:mm)?(:ss)?': ICT wall-clock -> UTC.
 *  - Anything else: default to now with a row warning.
 */
function parseOccurredAt(
  value: ExcelJS.CellValue,
): { date: Date; warning: string | null } {
  const pad = (n: number) => String(n).padStart(2, "0");

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const wall = `${value.getUTCFullYear()}-${pad(value.getUTCMonth() + 1)}-${pad(value.getUTCDate())}T${pad(value.getUTCHours())}:${pad(value.getUTCMinutes())}`;
    return { date: ictWallClockToUtc(wall), warning: null };
  }

  const text = extractCellText(value);
  if (text) {
    const match = text.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2})(?::(\d{2}))?(?::(\d{2}))?$/);
    if (match) {
      const wall = `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5] ?? "00"}`;
      return { date: ictWallClockToUtc(wall), warning: null };
    }
  }

  return { date: new Date(), warning: "could not parse occurred date — defaulted to now" };
}

export async function POST(request: Request) {
  const ctx = await requireRole(["ADMIN"]);
  if ("response" in ctx) return ctx.response;
  const limited = await limitUser("import", ctx.user.id, 5, 10 * 60_000);
  if (limited) return limited;
  const user = ctx.user;

  try {
    /* ---------------------------- File validation --------------------------- */
    const formData = await request.formData();
    const file = formData.get("file");
    if (!file || typeof file === "string") {
      return Response.json({ error: "No file provided" }, { status: 400 });
    }
    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      return Response.json({ error: "Only .xlsx files are supported" }, { status: 400 });
    }

    const workbook = new ExcelJS.Workbook();
    const data = Buffer.from(await file.arrayBuffer());
    // Cast needed: exceljs d.ts redeclares the global `Buffer` interface.
    await workbook.xlsx.load(data as unknown as Parameters<typeof workbook.xlsx.load>[0]);

    // Prefer a sheet whose name mentions "bug", otherwise the first sheet.
    const sheet =
      workbook.worksheets.find((ws) => /bug/i.test(ws.name)) ?? workbook.worksheets[0];
    if (!sheet) {
      return Response.json({ error: "No worksheet found in the file" }, { status: 422 });
    }

    /* --------------------------- Header detection --------------------------- */
    const headerMap = new Map<string, number>();
    sheet.getRow(1).eachCell({ includeEmpty: false }, (cell, colNumber) => {
      const text = extractCellText(cell.value);
      if (text) headerMap.set(normalizeHeaderText(text), colNumber);
    });

    const missing = REQUIRED_IMPORT_COLUMNS.filter(
      (name) => !headerMap.has(normalizeHeaderText(name)),
    );
    if (missing.length > 0) {
      return Response.json(
        { error: `Missing required column(s): ${missing.join(", ")}` },
        { status: 422 },
      );
    }

    // Lookup helpers bound to the detected header positions.
    const columnOf = (name: string): number | undefined =>
      headerMap.get(normalizeHeaderText(name));
    const cellText = (row: Row, name: string): string | null => {
      const col = columnOf(name);
      return col ? extractCellText(row.getCell(col).value) : null;
    };
    const cellRaw = (row: Row, name: string): ExcelJS.CellValue => {
      const col = columnOf(name);
      return col ? row.getCell(col).value : null;
    };

    /* ------------------------------ Row collection -------------------------- */
    const dataRows: Row[] = [];
    let capped = false;
    sheet.eachRow({ includeEmpty: false }, (row) => {
      if (row.number < 2) return; // header row
      if (dataRows.length >= MAX_IMPORT_ROWS) {
        capped = true; // ignore everything past the cap
        return;
      }
      dataRows.push(row);
    });

    /* --------------------------- Feature lookup ----------------------------- */
    // Features are a small master lookup; cache by trim+lowercase name so
    // repeated rows resolve without round-trips. Missing names are created
    // silently (isActive: true).
    const featureCache = new Map<string, number>();
    const existingFeatures = await db.feature.findMany({ select: { id: true, name: true } });
    for (const feature of existingFeatures) {
      featureCache.set(feature.name.trim().toLowerCase(), feature.id);
    }

    const resolveFeature = async (name: string): Promise<number> => {
      const key = name.trim().toLowerCase();
      const cached = featureCache.get(key);
      if (cached !== undefined) return cached;

      let feature;
      try {
        feature = await db.feature.create({ data: { name: name.trim(), isActive: true } });
      } catch {
        // Unique-constraint race: fall back to fetching the winner.
        feature = await db.feature.findFirst({ where: { name: name.trim() } });
        if (!feature) throw new Error(`Failed to resolve feature '${name}'`);
      }
      featureCache.set(key, feature.id);
      return feature.id;
    };

    /* ------------------------------ Row processing -------------------------- */
    let imported = 0;
    let updated = 0;
    let skipped = 0;
    const errors: string[] = [];

    // The "No." column enables idempotent re-imports: rows whose No. matches
    // an existing ticket id update that ticket instead of creating a copy.
    const noColumn = columnOf("No.");

    for (const row of dataRows) {
      const featureName = cellText(row, "Feature");
      const issue = cellText(row, "Issue");
      const expected = cellText(row, "Expected");
      const result = cellText(row, "Result");

      // Fully empty row: skip silently.
      if (!featureName && !issue && !expected && !result) continue;

      // Sample rows ("e.g. ..." in Issue/Expected/Result): skip silently.
      const isSample = [issue, expected, result].some(
        (text) => text !== null && text.toLowerCase().startsWith("e.g."),
      );
      if (isSample) {
        skipped++;
        continue;
      }

      // Missing a required field: record a row error.
      if (!featureName || !issue || !expected || !result) {
        errors.push(`Row ${row.number}: Issue, Expected, Result and Feature are required`);
        skipped++;
        continue;
      }

      /* --------------------------- Field mapping ---------------------------- */
      const screenName = cellText(row, "Screen") ?? "Unspecified screen";
      const likelyCause = cellText(row, "Likely cause");
      const fixRequirement = cellText(row, "Fix requirement");
      const clientName = cellText(row, "Client Name");
      const appVersion = cellText(row, "App Version");
      const deviceOsInfo = cellText(row, "Device / OS");

      const triage = parseEnumText(
        TRIAGE_TEXT_MAP,
        cellText(row, "Bug or by design"),
        "PENDING",
        (value) => `unrecognized classification '${value}' — defaulted to Pending Feedback`,
      );
      if (triage.warning) errors.push(`Row ${row.number}: ${triage.warning}`);

      const workflow = parseEnumText(
        WORKFLOW_TEXT_MAP,
        cellText(row, "Workflow Status"),
        "FEEDBACK",
        (value) => `unrecognized workflow status '${value}' — defaulted to Feedback`,
      );
      if (workflow.warning) errors.push(`Row ${row.number}: ${workflow.warning}`);

      const occurred = parseOccurredAt(cellRaw(row, "Occurred At (UTC+7)"));
      if (occurred.warning) errors.push(`Row ${row.number}: ${occurred.warning}`);

      const featureId = await resolveFeature(featureName);

      /* ------------------------- Upsert: update or create ------------------- */
      const noText = noColumn ? extractCellText(row.getCell(noColumn).value) : null;
      const parsedNo =
        noText && /^\d+$/.test(noText) && Number(noText) > 0 ? Number(noText) : null;
      const existing =
        parsedNo !== null
          ? await db.bugReport.findUnique({
            where: { id: parsedNo },
            include: { feature: true },
          })
          : null;

      if (existing) {
        // Compare every imported field and collect audit rows for changes.
        const data: Prisma.BugReportUncheckedUpdateInput = {};
        const auditEntries: { fieldName: string; oldValue: string | null; newValue: string | null }[] = [];
        const track = (
          field: keyof Prisma.BugReportUncheckedUpdateInput,
          label: string,
          oldValue: string | null,
          newValue: string | null,
        ) => {
          if (oldValue === newValue) return;
          data[field] = newValue as never;
          auditEntries.push({ fieldName: label, oldValue, newValue });
        };

        track("featureId", "Feature", existing.feature.name, featureName);
        track("screenName", "Screen", existing.screenName, screenName);
        track("issueSummary", "Issue", existing.issueSummary, issue);
        track("expectedBehavior", "Expected", existing.expectedBehavior, expected);
        track("actualResult", "Result", existing.actualResult, result);
        const oldTriageLabel =
          TRIAGE_LABELS[existing.triageClassification as TriageClassification] ??
          existing.triageClassification;
        const newTriageLabel = TRIAGE_LABELS[triage.value] ?? triage.value;
        if (oldTriageLabel !== newTriageLabel) {
          data.triageClassification = triage.value; // store the enum, not the label
          auditEntries.push({ fieldName: "Triage classification", oldValue: oldTriageLabel, newValue: newTriageLabel });
        }
        track("likelyCause", "Likely cause", existing.likelyCause, likelyCause);
        track("fixRequirement", "Fix requirement", existing.fixRequirement, fixRequirement);
        const oldWorkflowLabel =
          WORKFLOW_LABELS[existing.workflowStatus as WorkflowStatus] ?? existing.workflowStatus;
        const newWorkflowLabel = WORKFLOW_LABELS[workflow.value] ?? workflow.value;
        if (oldWorkflowLabel !== newWorkflowLabel) {
          data.workflowStatus = workflow.value; // store the enum, not the label
          auditEntries.push({ fieldName: "Workflow status", oldValue: oldWorkflowLabel, newValue: newWorkflowLabel });
        }
        track("clientName", "Client Name", existing.clientName, clientName);
        track("appVersion", "App Version", existing.appVersion, appVersion);
        track("deviceOsInfo", "Device / OS", existing.deviceOsInfo, deviceOsInfo);
        const oldOccurred = formatICT(existing.occurredAt);
        const newOccurredWall = formatICT(occurred.date);
        if (oldOccurred !== newOccurredWall) {
          data.occurredAt = occurred.date;
          auditEntries.push({ fieldName: "Occurred At", oldValue: oldOccurred, newValue: newOccurredWall });
        }

        if (Object.keys(data).length > 0) {
          await db.$transaction(async (tx) => {
            await tx.bugReport.update({ where: { id: existing.id }, data });
            if (auditEntries.length > 0) {
              await tx.auditLog.createMany({
                data: auditEntries.map((entry) => ({
                  bugReportId: existing.id,
                  changedBy: user.id,
                  fieldName: entry.fieldName,
                  oldValue: entry.oldValue,
                  newValue: entry.newValue,
                })),
              });
            }
          });
          updated++;
        } else {
          // Row matches the stored ticket exactly: count as skipped (no-op).
          skipped++;
        }
        continue;
      }

      await db.bugReport.create({
        data: {
          // SRS: the DB id maps directly to the "No." column, so a legacy
          // sheet with No. 1..N is digitized with the same numbering. When
          // the No. is free (or the column is absent) we fall back to the
          // autoincrement id.
          ...(parsedNo !== null ? { id: parsedNo } : {}),
          featureId,
          screenName,
          issueSummary: issue,
          expectedBehavior: expected,
          actualResult: result,
          triageClassification: triage.value,
          likelyCause,
          fixRequirement,
          clientName,
          appVersion,
          deviceOsInfo,
          attachmentUrls: "[]",
          occurredAt: occurred.date,
          workflowStatus: workflow.value,
          reporterId: user.id, // the importing admin becomes the reporter
          // assignee intentionally left null
        },
      });
      imported++;
    }

    if (imported > 0) {
      // Explicit `id` inserts bypass PostgreSQL's sequence; advance it past MAX(id).
      await db.$executeRaw`SELECT setval(pg_get_serial_sequence('"BugReport"', 'id'), COALESCE((SELECT MAX(id) FROM "BugReport"), 1), (SELECT COUNT(*) > 0 FROM "BugReport"))`;
    }

    if (capped) errors.push("Import stopped at 10000 rows");

    return Response.json({ imported, updated, skipped, errors }, { status: 200 });
  } catch (error) {
    console.error("POST /api/import failed:", error);
    return Response.json({ error: "Failed to process the Excel file" }, { status: 500 });
  }
}
