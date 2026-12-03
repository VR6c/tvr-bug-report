/**
 * BITS seed data — demo users, master features and sample bug reports.
 * Run with: bunx tsx prisma/seed.ts  (or bun prisma/seed.ts)
 */
import { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcryptjs";

const db = new PrismaClient();

// Helper: build a UTC instant from an ICT (UTC+7) wall-clock time
function ict(dateStr: string): Date {
  // dateStr: 'YYYY-MM-DD HH:mm' interpreted as Asia/Phnom_Penh local time
  const [d, t = "09:00"] = dateStr.split(" ");
  const [y, m, day] = d.split("-").map(Number);
  const [hh, mm] = t.split(":").map(Number);
  // UTC+7 => subtract 7h to get UTC
  return new Date(Date.UTC(y, m - 1, day, hh - 7, mm));
}

async function main() {
  console.log("Seeding BITS database...");

  const passwordHash = await bcrypt.hash("bits1234", 10);

  const users = [
    { fullName: "System Admin", email: "admin@bits.app", role: "ADMIN" },
    { fullName: "Pisey Chan (QA Lead)", email: "pm@bits.app", role: "PRODUCT_QA" },
    { fullName: "Dara Sok (Developer)", email: "dev@bits.app", role: "DEVELOPER" },
    { fullName: "Sopheak Ny (Support)", email: "reporter@bits.app", role: "REPORTER" },
  ];

  const createdUsers: Record<string, { id: number; fullName: string }> = {};
  for (const u of users) {
    const user = await db.user.upsert({
      where: { email: u.email },
      update: { fullName: u.fullName, role: u.role, passwordHash, isActive: true },
      create: { fullName: u.fullName, email: u.email, passwordHash, role: u.role },
    });
    createdUsers[u.role] = { id: user.id, fullName: user.fullName };
  }
  console.log("Users seeded:", Object.keys(createdUsers).join(", "));

  const featureNames = [
    "Leave", "Check-in", "Payroll", "Attendance", "Recruitment", "Performance",
  ];
  for (const name of featureNames) {
    await db.feature.upsert({ where: { name }, update: {}, create: { name } });
  }
  const features = await db.feature.findMany();
  const featureByName = Object.fromEntries(features.map((f) => [f.name, f.id]));
  console.log("Features seeded:", featureNames.join(", "));

  const existingBugs = await db.bugReport.count();
  if (existingBugs > 0) {
    console.log(`Bug reports already exist (${existingBugs}); skipping sample data.`);
    return;
  }

  const reporterId = createdUsers["REPORTER"].id;
  const qaId = createdUsers["PRODUCT_QA"].id;
  const devId = createdUsers["DEVELOPER"].id;

  const samples = [
    {
      feature: "Leave", screenName: "Leave request form (Employee app)",
      issueSummary: "Submitting a leave request on 31 Dec silently fails with no error message.",
      expectedBehavior: "The request is saved and a confirmation toast appears.",
      actualResult: "Button spins for 2 seconds then nothing happens; request not listed.",
      triage: "BUG", status: "IN_PROGRESS", likelyCause: "Date-range validator rejects year-end dates because of a UTC+7 boundary check bug in leave-rule-engine.ts (rule #12).",
      fixRequirement: "When I submit a leave request for 31 Dec, the request is created successfully and appears in 'My requests'.",
      client: null as string | null, version: "v2.4.1", device: "iOS 18, iPhone 15",
      occurred: "2026-11-28 09:15", assignee: devId,
    },
    {
      feature: "Check-in", screenName: "Check-in dashboard (Employee app)",
      issueSummary: "GPS check-in allowed while user is 500m away from office.",
      expectedBehavior: "Check-in is blocked outside the 150m geofence radius.",
      actualResult: "Check-in succeeds even when GPS reports distance > 400m.",
      triage: "BUG", status: "TRIAGED", likelyCause: null,
      fixRequirement: null,
      client: "ACME Cambodia", version: "v2.4.0", device: "Android 15, Pixel 8",
      occurred: "2026-11-27 08:02", assignee: devId,
    },
    {
      feature: "Payroll", screenName: "Payslip detail (Client portal)",
      issueSummary: "Payslip PDF shows overtime hours duplicated for public holidays.",
      expectedBehavior: "Holiday overtime counted once at 2x rate.",
      actualResult: "Two line items for the same holiday shift.",
      triage: "PENDING", status: "NEW", likelyCause: null, fixRequirement: null,
      client: "Banyan Retail", version: "v2.4.1", device: "Chrome 130 / Windows 11",
      occurred: "2026-11-26 17:40", assignee: null,
    },
    {
      feature: "Attendance", screenName: "Monthly summary (Admin dashboard)",
      issueSummary: "Late-minutes column is blank for users hired after the 15th.",
      expectedBehavior: "Late minutes computed from hire date onwards.",
      actualResult: "Column empty; export shows 0 for all days.",
      triage: "NEED_INFO", status: "NEW", likelyCause: null, fixRequirement: null,
      client: null, version: "v2.3.9", device: "Safari 18 / macOS Sequoia",
      occurred: "2026-11-25 10:05", assignee: null,
    },
    {
      feature: "Leave", screenName: "Leave balance card (Client portal)",
      issueSummary: "Annual leave balance does not deduct after approved request.",
      expectedBehavior: "Balance decrements immediately on approval.",
      actualResult: "Balance updates only after midnight.",
      triage: "BUG", status: "READY_FOR_QA",
      likelyCause: "Balance cache invalidated by a nightly cron instead of on approval event.",
      fixRequirement: "When a leave request is approved, the balance on the portal card decreases immediately without reload.",
      client: "ACME Cambodia", version: "v2.4.1", device: "Chrome 130 / Windows 11",
      occurred: "2026-11-24 14:22", assignee: devId,
    },
    {
      feature: "Payroll", screenName: "Payroll run wizard (Admin dashboard)",
      issueSummary: "Cannot select previous month when current month has payroll already run.",
      expectedBehavior: "Backfill runs for any unlocked past month.",
      actualResult: "Month picker greys out all past months.",
      triage: "BY_DESIGN", status: "CLOSED",
      likelyCause: "Working as intended: backfill is disabled once books are locked by Finance policy PAY-04.",
      fixRequirement: null,
      client: null, version: "v2.4.0", device: "Edge 131 / Windows 11",
      occurred: "2026-11-20 11:30", assignee: null,
    },
    {
      feature: "Recruitment", screenName: "Candidate pipeline (Sales portal)",
      issueSummary: "Dragging candidate card between stages does not persist after refresh.",
      expectedBehavior: "Stage change persists and is audit-logged.",
      actualResult: "Card snaps back to original stage on reload.",
      triage: "BUG", status: "IN_PROGRESS",
      likelyCause: "Optimistic dnd update never fires PATCH; websocket ack handler missing for 'stage_change'.",
      fixRequirement: "After dragging a candidate to a new stage and reloading, the card stays in the new stage.",
      client: "Lotus Hiring", version: "v2.4.1", device: "Firefox 133 / Ubuntu 24.04",
      occurred: "2026-11-29 16:48", assignee: devId,
    },
    {
      feature: "Performance", screenName: "KPI review form (Employee app)",
      issueSummary: "Emoji rating breaks submission on Android keyboards.",
      expectedBehavior: "Rating selectable and submitted correctly.",
      actualResult: "Form refuses to submit; console shows validation error on emoji field.",
      triage: "PENDING", status: "NEW", likelyCause: null, fixRequirement: null,
      client: null, version: "v2.4.1", device: "Android 14, Galaxy A54",
      occurred: "2026-11-30 08:55", assignee: null,
    },
  ];

  let no = 0;
  for (const s of samples) {
    no += 1;
    const bug = await db.bugReport.create({
      data: {
        featureId: featureByName[s.feature],
        screenName: s.screenName,
        issueSummary: s.issueSummary,
        expectedBehavior: s.expectedBehavior,
        actualResult: s.actualResult,
        triageClassification: s.triage,
        likelyCause: s.likelyCause,
        fixRequirement: s.fixRequirement,
        clientName: s.client,
        appVersion: s.version,
        deviceOsInfo: s.device,
        occurredAt: ict(s.occurred),
        workflowStatus: s.status,
        reporterId,
        assigneeId: s.assignee,
      },
    });

    // Seed matching audit history
    const logs: { fieldName: string; oldValue: string | null; newValue: string | null; changedBy: number }[] = [];
    if (s.triage !== "PENDING") {
      logs.push({ fieldName: "Triage classification", oldValue: "Pending Triage", newValue: s.triage === "BY_DESIGN" ? "By design" : s.triage === "NEED_INFO" ? "Need info" : "Bug", changedBy: qaId });
      if (s.status === "NEW") logs.push({ fieldName: "Workflow status", oldValue: "New", newValue: "Triaged", changedBy: qaId });
    }
    if (s.status !== "NEW") {
      logs.push({ fieldName: "Workflow status", oldValue: "Triaged", newValue: "In Progress", changedBy: devId });
    }
    if (s.status === "READY_FOR_QA" || s.status === "CLOSED") {
      logs.push({ fieldName: "Workflow status", oldValue: "In Progress", newValue: "Ready for QA", changedBy: devId });
    }
    if (s.status === "CLOSED") {
      logs.push({ fieldName: "Workflow status", oldValue: "Ready for QA", newValue: "Closed", changedBy: qaId });
    }
    if (s.assignee) {
      logs.push({ fieldName: "Assignee", oldValue: null, newValue: createdUsers["DEVELOPER"].fullName, changedBy: qaId });
    }
    for (const l of logs) {
      await db.auditLog.create({
        data: { bugReportId: bug.id, changedBy: l.changedBy, fieldName: l.fieldName, oldValue: l.oldValue, newValue: l.newValue },
      });
    }
  }

  // A notification for the Need info ticket (ticket #4)
  const needInfoBug = await db.bugReport.findFirst({ where: { triageClassification: "NEED_INFO" } });
  if (needInfoBug) {
    await db.notification.create({
      data: {
        userId: reporterId,
        bugReportId: needInfoBug.id,
        message: `Ticket #${needInfoBug.id} needs more info: "${needInfoBug.issueSummary.slice(0, 80)}" — please add reproduction details and logs.`,
        type: "NEED_INFO",
      },
    });
  }

  console.log(`Seeded ${no} sample bug reports with audit history.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
