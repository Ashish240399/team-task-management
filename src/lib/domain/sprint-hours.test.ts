import { describe, expect, it } from "vitest";
import { buildSprintHoursReport, type SprintHoursInput } from "./sprint-hours";

export function fixture(): SprintHoursInput {
  return {
    project: { id: "p", code: "APP", name: "Application", status: "active" },
    sprint: { id: "s", projectId: "p", name: "Sprint 1", startDate: "2026-11-30", workingDates: ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"] },
    timezone: "Asia/Kolkata", autoPauseHours: 2, exportedAt: new Date("2026-11-30T12:00:00Z"),
    people: [{ id: "dev", name: "Developer", username: "dev" }, { id: "qa", name: "Tester", username: "qa" }],
    items: [{ id: "t", parentId: null, title: "Search", description: "Search flow", status: "todo", priority: "medium", assigneeId: null, estimateHours: 8, isProposed: false }],
    logs: [], submissions: [], events: [],
  };
}
const log = (id: string, itemId = "t", userId = "dev", durationMin = 60) => ({ id, itemId, userId, kind: "dev", source: "timer", approvalStatus: "approved", workDate: "2026-11-30", startedAt: new Date("2026-11-30T06:00:00Z"), endedAt: new Date("2026-11-30T07:00:00Z"), durationMin });

describe("sprint hours snapshot", () => {
  it("excludes the unanswered hour from running exports without mutating the log", () => {
    const input = fixture();
    input.autoPauseHours = 10;
    input.exportedAt = new Date("2026-11-30T17:30:00Z");
    input.logs = [{ ...log("unanswered"), startedAt: new Date("2026-11-30T14:30:00Z"), confirmationRequestedAt: new Date("2026-11-30T16:30:00Z"), endedAt: null, durationMin: 0 }];
    const report = buildSprintHoursReport(input);
    expect(report.logs[0]).toMatchObject({ runningHours: 2, timerState: "Cutoff reached", effectiveEnd: new Date("2026-11-30T16:30:00Z") });
    expect(input.logs[0].endedAt).toBeNull();
  });
  it("keeps unassigned and unstarted tasks visible with status and blank actual dates", () => {
    const report = buildSprintHoursReport(fixture());
    expect(report.items[0]).toMatchObject({ title: "Search", statusLabel: "To Do", assigneeName: "Unassigned", actualStart: null, completedAt: null, actualHours: 0 });
    expect(report.summary).toMatchObject({ plannedHours: 8, actualHours: 0, varianceHours: -8 });
  });
  it("counts executable estimates and every approved log once, preserving historical parent work", () => {
    const input = fixture();
    input.items.push({ ...input.items[0], id: "child", parentId: "t", title: "API", estimateHours: 3 }, { ...input.items[0], id: "proposed", parentId: "t", title: "Proposal", estimateHours: 20, isProposed: true });
    input.logs = [log("parent"), log("child", "child", "dev", 90), { ...log("qa", "child", "qa", 30), kind: "qa" }, { ...log("pending", "child", "dev", 120), approvalStatus: "pending" }, { ...log("rejected", "child", "dev", 180), approvalStatus: "rejected" }, { ...log("rework", "child", "dev", 15), kind: "rework" }];
    const report = buildSprintHoursReport(input);
    expect(report.summary).toMatchObject({ plannedHours: 3, devHours: 2.5, qaHours: 0.5, reworkHours: 0.25, actualHours: 3.25, pendingHours: 2, rejectedHours: 3, varianceHours: -0.25 });
    expect(report.items.find(row => row.id === "t")).toMatchObject({ actualHours: 1, rollupActualHours: 3.25 });
    expect(report.people.find(row => row.id === "qa")).toMatchObject({ actualHours: 0.5 });
    expect(report.logs).toHaveLength(6);
  });
  it("tracks the actual workers through pickup and handover rather than the current assignee", () => {
    const input = fixture(); input.items[0].assigneeId = "qa";
    input.logs = [log("first"), { ...log("second", "t", "qa", 30), kind: "rework" }];
    const report = buildSprintHoursReport(input);
    expect(report.items[0]).toMatchObject({ assigneeName: "Tester", contributors: "Developer; Tester", actualHours: 1.5 });
    expect(report.people.find(row => row.id === "dev")).toMatchObject({ actualHours: 1 });
  });
  it("caps running time at the configured cutoff without counting it as approved closed time", () => {
    const input = fixture();
    input.logs = [{ ...log("expired"), startedAt: new Date("2026-11-30T08:00:00Z"), endedAt: null, durationMin: 0 }, { ...log("active", "t", "qa"), startedAt: new Date("2026-11-30T11:30:00Z"), endedAt: null, durationMin: 0 }];
    const original = structuredClone(input);
    const report = buildSprintHoursReport(input);
    expect(report.summary).toMatchObject({ actualHours: 0, runningHours: 2.5 });
    expect(report.items[0]).toMatchObject({ actualStart: null, actualEnd: null, runningStart: new Date("2026-11-30T08:00:00Z") });
    expect(report.logs[0]).toMatchObject({ runningHours: 2, timerState: "Cutoff reached", effectiveEnd: new Date("2026-11-30T10:00:00Z") });
    expect(input).toEqual(original);
  });
  it("never derives actual start dates from rejected or pending time", () => {
    const input = fixture(); input.logs = [{ ...log("pending"), approvalStatus: "pending" }, { ...log("rejected"), approvalStatus: "rejected" }];
    expect(buildSprintHoursReport(input).items[0].actualStart).toBeNull();
  });
  it("exports all app statuses and missing contributor identities", () => {
    const input = fixture();
    const statuses = ["todo", "in_progress", "paused", "blocked", "ready_for_qa", "in_qa", "qa_failed", "done", "ready_for_prod"];
    input.items = statuses.map((status, index) => ({ ...input.items[0], id: String(index), status }));
    input.logs = [log("missing", "0", "deleted")];
    const report = buildSprintHoursReport(input);
    expect(report.items.map(row => row.statusLabel)).toEqual(["To Do", "In Progress", "Paused", "Blocked", "Ready for QA", "In QA", "QA Failed", "Done", "Ready for prod"]);
    expect(report.people[0]).toMatchObject({ id: "deleted", name: "Unavailable (deleted)" });
  });
  it("attributes final QA acceptance independently from developer submission and the assignee", () => {
    const input = fixture(); const at = new Date("2026-11-30T10:00:00Z");
    input.items[0] = { ...input.items[0], status: "ready_for_prod", completedAt: at, assigneeId: "someone-else" };
    input.submissions = [{ id: "submission", itemId: "t", number: 1, developerId: "dev", submittedAt: new Date("2026-11-30T09:00:00Z"), devHoursSinceLast: 4, qaRequired: true, qa: { userId: "qa", result: "pass", at, qaHours: 0.5 } }];
    input.events = [{ itemId: "t", actorId: "qa", action: "pass", at, fromStatus: "in_qa", toStatus: "ready_for_prod" }];
    expect(buildSprintHoursReport(input).items[0]).toMatchObject({ submittedBy: "Developer", completedBy: "Tester", completionSource: "QA acceptance", completedAt: at });
  });
  it("does not reuse older delivery evidence after an admin override or reopening", () => {
    const input = fixture(); const at = new Date("2026-11-30T10:00:00Z");
    input.items[0] = { ...input.items[0], status: "done", completedAt: at };
    input.submissions = [{ id: "old", itemId: "t", number: 1, developerId: "dev", submittedAt: new Date("2026-11-29T10:00:00Z"), devHoursSinceLast: 4, qaRequired: false, qa: { result: "not_required" } }];
    expect(buildSprintHoursReport(input).items[0]).toMatchObject({ completedBy: "Not recorded", completionSource: "Not recorded" });
    input.events = [{ itemId: "t", actorId: "qa", action: "status_override", at, toStatus: "done" }];
    expect(buildSprintHoursReport(input).items[0]).toMatchObject({ completedBy: "Tester", completionSource: "Admin override" });
    input.items[0].status = "in_progress";
    expect(buildSprintHoursReport(input).items[0]).toMatchObject({ completedAt: null, completedBy: "", completionSource: "" });
  });
  it("supports empty sprints with zero totals", () => {
    const input = fixture(); input.items = [];
    expect(buildSprintHoursReport(input)).toMatchObject({ summary: { plannedHours: 0, actualHours: 0 }, items: [], people: [], logs: [], deliveries: [] });
  });
  it("labels derived parent completion separately and retains outside-calendar work", () => {
    const input = fixture(); const at = new Date("2026-11-29T10:00:00Z");
    input.items[0] = { ...input.items[0], status: "done", completedAt: at };
    input.items.push({ ...input.items[0], id: "child", parentId: "t", title: "API", estimateHours: 3 });
    input.logs = [{ ...log("earlier", "child"), workDate: "2026-11-29", startedAt: new Date("2026-11-29T08:00:00Z"), endedAt: new Date("2026-11-29T09:00:00Z") }];
    const report = buildSprintHoursReport(input);
    expect(report.items[0]).toMatchObject({ completionSource: "Derived from subtasks", completedBy: "See subtasks", rollupActualHours: 1 });
    expect(report.summary.actualHours).toBe(1);
    expect(report.logs[0].workDate).toBe("2026-11-29");
  });
  it("identifies the actual no-QA finisher from the terminal transition", () => {
    const input = fixture(); const at = new Date("2026-11-30T10:00:00Z");
    input.items[0] = { ...input.items[0], status: "done", completedAt: at, assigneeId: "qa" };
    input.events = [{ itemId: "t", actorId: "dev", action: "submit", at: new Date(at.getTime() + 20), fromStatus: "in_progress", toStatus: "done" }];
    expect(buildSprintHoursReport(input).items[0]).toMatchObject({ assigneeName: "Tester", completedBy: "Developer", completionSource: "No-QA submission" });
  });
  it("matches the project's derived parent status while exposing a stored admin override separately", () => {
    const input = fixture(); const at = new Date("2026-11-30T10:00:00Z");
    input.items[0] = { ...input.items[0], status: "done", completedAt: at };
    input.items.push({ ...input.items[0], id: "child", parentId: "t", title: "API", status: "todo", estimateHours: 3, plannedStartDate: "2026-12-01", plannedFinishDate: "2026-12-02", completedAt: null });
    input.events = [{ itemId: "t", actorId: "qa", action: "status_override", at, toStatus: "done" }];
    expect(buildSprintHoursReport(input).items[0]).toMatchObject({ statusLabel: "To Do", storedStatusLabel: "Done", estimateHours: 3, plannedStartDate: "2026-12-01", plannedFinishDate: "2026-12-02", completedAt: null, completedBy: "", lastOverrideBy: "Tester", lastOverrideAt: at });
  });
  it("includes zero-time handover submitters, distinguishes duplicate names and excludes rejected-only claims from contributors", () => {
    const input = fixture();
    input.people = [{ id: "first", name: "Alex", username: "alex.one" }, { id: "second", name: "Alex", username: "alex.two" }, { id: "claim", name: "Claimant", username: "claim" }];
    input.logs = [log("worked", "t", "first"), { ...log("rejected", "t", "claim"), approvalStatus: "rejected" }];
    input.submissions = [{ id: "s", itemId: "t", number: 1, developerId: "second", submittedAt: new Date("2026-11-30T10:00:00Z"), devHoursSinceLast: 1, qaRequired: false, qa: { result: "not_required" } }];
    const report = buildSprintHoursReport(input);
    expect(report.items[0].contributors).toBe("Alex (@alex.one); Alex (@alex.two)");
    expect(report.people.find(person => person.id === "second")).toMatchObject({ actualHours: 0 });
    expect(report.people.find(person => person.id === "claim")).toMatchObject({ actualHours: 0, rejectedHours: 1 });
  });
});
