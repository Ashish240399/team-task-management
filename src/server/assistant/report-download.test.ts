// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const reads = vi.hoisted(() => ({ dailyWorkReport: vi.fn(), timesheet: vi.fn(), scorecard: vi.fn(), projectReport: vi.fn() }));
vi.mock("@/server/queries", () => ({ dailyWorkReport: reads.dailyWorkReport }));
vi.mock("@/server/insights", () => ({ timesheet: reads.timesheet, scorecard: reads.scorecard, projectReport: reads.projectReport }));
import { buildReportDownload } from "./report-download";
import type { CurrentUser } from "@/server/auth";

const userId = "111111111111111111111111", projectId = "222222222222222222222222";
const admin: CurrentUser = { id: userId, name: "Admin", username: "admin", roles: ["admin"], isAdmin: true, isQa: false, capacityHoursPerDay: 8 };
beforeEach(() => vi.resetAllMocks());

describe("authorized report CSV downloads", () => {
  it("uses the shared daily writer including formula escaping and exact existing columns", async () => {
    reads.dailyWorkReport.mockResolvedValue({ date: "2026-11-24", user: { name: "Ana" }, segments: [{ projectCode: "APP", title: "=SUM(A1)", kind: "rework", source: "manual", startedAt: "2026-11-24T04:30:00Z", endedAt: "2026-11-24T05:30:00Z", durationMin: 60, pauseReason: "Lunch" }] });
    const result = await buildReportDownload(admin, "exportDailyReportCsv", { userId, date: "2026-11-24" });
    expect(result).toEqual({ filename: "daily-Ana-2026-11-24.csv", content: '"Date","Person","Project","Task","Kind","Start","End","Minutes","Pause reason"\n"2026-11-24","Ana","APP","\'=SUM(A1)","Manual + Rework","10:00","11:00","60","Lunch"' });
    expect(reads.dailyWorkReport).toHaveBeenCalledExactlyOnceWith(admin, userId, "2026-11-24");
  });

  it("exports every timesheet row and the existing totals rather than bounded chat projections", async () => {
    reads.timesheet.mockResolvedValue({ days: ["2026-11-24"], rows: [{ userId, name: "Ana", cells: [{ date: "2026-11-24", minutes: 75, capacityMin: 480, short: true }], totalMin: 75, capacityMin: 480 }], dayTotals: [75], grandTotal: 75 });
    const result = await buildReportDownload(admin, "exportTimesheetCsv", { from: "2026-11-24", to: "2026-11-24", userId });
    expect(result).toEqual({ filename: "timesheet-2026-11-24-2026-11-24.csv", content: '"Person","2026-11-24","Total (h)","Capacity (h)"\n"Ana","1.25","1.25","8"\n"Total","1.25","1.25",""' });
    expect(reads.timesheet).toHaveBeenCalledExactlyOnceWith(admin, "2026-11-24", "2026-11-24", userId);
  });

  it("includes more than twenty people in the downloaded CSV", async () => {
    reads.timesheet.mockResolvedValue({ days: ["2026-11-24"], rows: Array.from({ length: 25 }, (_, index) => ({ userId: `${index}`, name: `Person ${index}`, cells: [{ date: "2026-11-24", minutes: 60, capacityMin: 480, short: true }], totalMin: 60, capacityMin: 480 })), dayTotals: [1500], grandTotal: 1500 });
    const result = await buildReportDownload(admin, "exportTimesheetCsv", { from: "2026-11-24", to: "2026-11-24" });
    expect(result.content.split("\n")).toHaveLength(27);
    expect(result.content).toContain('"Person 24","1","1","8"');
    expect(result.content).toContain('"Total","25","25",""');
  });

  it("exports the existing scorecard metric columns and samples", async () => {
    const sampled = { value: 1, sample: 2 };
    reads.scorecard.mockResolvedValue({ prevFrom: "2026-10-01", prevTo: "2026-10-31", rows: [{ id: userId, name: "Ana", roles: ["member"], current: { estimateAccuracy: sampled, withinEstimateRate: sampled, qaFirstPassRate: sampled, avgSubmissionsToPass: sampled, reworkHours: 2, blockedHours: 3, responsiveness: { ackHours: 4, deliverHours: 5, sample: 1 }, utilization: 80, throughput: { items: 6, hours: 7 } }, previous: {} }] });
    const result = await buildReportDownload(admin, "exportTeamScorecardCsv", { from: "2026-11-01", to: "2026-11-24" });
    expect(result).toEqual({ filename: "scorecard-2026-11-01-2026-11-24.csv", content: '"Person","Estimate accuracy","Within estimate","QA first-pass","Submissions to pass","Rework hours","Blocked hours","Responsiveness","Utilization","Throughput","Sample (items done)"\n"Ana","1","1","1","1","2","3","4","80","6","6"' });
    expect(reads.scorecard).toHaveBeenCalledExactlyOnceWith("2026-11-01", "2026-11-24");
  });

  it.each([
    { operation: "exportProjectItemsCsv", filename: "APP-items.csv", content: '"Item","Sprint","Assignee","Status","Branch","Type","Requested by","Requested on","Estimate (h)","Dev (h)","Rework (h)","QA (h)","Actual (h)","Variance %","QA fails"\n"Ship","Sprint 1","Ana","Done","feature/ship","Original (PRD)","Client","2026-11-01","2","1","0.5","0.25","1.5","-25","1"' },
    { operation: "exportQaLoopsCsv", filename: "APP-qa-loop.csv", content: '"Item","Sprint","Branch","Submission","Developer","Submitted","Commits","Fix description","QA result","QA reason","QA by"\n"Ship","Sprint 1","feature/ship","2","Ana","24 Nov 2026 10:00 IST","https://github.com/a/b/commit/abc (Fixed input)","Handled null","Pass","Looks good","Tester"' },
    { operation: "exportProjectIssuesCsv", filename: "APP-issues.csv", content: '"Task","#","Title","Severity","Status","Logged by","Logged at","Description","Latest fix comment","History"\n"Ship","1","Input crashes","High","Verified","Tester","24 Nov 2026 10:00 IST","Null input","Handled null","24 Nov 2026 10:00 IST Ana: Fixed — retest — Handled null"' },
  ])("$operation keeps the existing project CSV columns", async ({ operation, filename, content }) => {
    reads.projectReport.mockResolvedValue({ project: { id: projectId, name: "App", code: "APP" }, rows: [{ id: userId, title: "Ship", sprintName: "Sprint 1", assignee: "Ana", status: "done", branch: "feature/ship", origin: "original", requestedBy: "Client", requestedAt: "2026-11-01", estimateMin: 120, devMin: 60, reworkMin: 30, qaMin: 15, actualMin: 90, variancePct: -25, qaFails: 1 }], loop: [{ itemTitle: "Ship", sprintName: "Sprint 1", branch: "feature/ship", number: 2, developer: "Ana", submittedAt: "2026-11-24T04:30:00Z", commits: [{ url: "https://github.com/a/b/commit/abc", description: "Fixed input" }], fixDescription: "Handled null", qaResult: "pass", qaReason: "Looks good", qaBy: "Tester" }], issues: [{ itemTitle: "Ship", number: 1, title: "Input crashes", severity: "high", status: "verified", createdByName: "Tester", createdAt: "2026-11-24T04:30:00Z", description: "Null input", events: [{ at: "2026-11-24T04:30:00Z", byName: "Ana", kind: "transition", status: "fixed", comment: "Handled null" }] }], late: {} });
    expect(await buildReportDownload(admin, operation, { projectId })).toEqual({ filename, content });
    expect(reads.projectReport).toHaveBeenCalledExactlyOnceWith(admin, projectId);
  });

  it.each([
    { operation: "exportDailyReportCsv", fields: { userId, date: "2026-02-30" } },
    { operation: "exportTimesheetCsv", fields: { from: "2026-11-25", to: "2026-11-24" } },
    { operation: "exportProjectItemsCsv", fields: { projectId, filename: "chosen.csv" } },
    { operation: "exportTeamScorecardCsv", fields: { from: "2020-01-01", to: "2026-01-01" } },
    { operation: "exportData", fields: {} },
  ])("rejects $operation invalid fields before querying", async ({ operation, fields }) => {
    await expect(buildReportDownload(admin, operation, fields)).rejects.toThrow();
    for (const read of Object.values(reads)) expect(read).not.toHaveBeenCalled();
  });

  it("denies a non-Admin before any report read", async () => {
    await expect(buildReportDownload({ ...admin, isAdmin: false }, "exportTimesheetCsv", { from: "2026-11-24", to: "2026-11-24" })).rejects.toThrow(/admin/i);
    expect(reads.timesheet).not.toHaveBeenCalled();
  });
});
