// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Types } from "mongoose";
import type { CurrentUser } from "./auth";
const m = vi.hoisted(() => ({ connect: vi.fn(), project: vi.fn(), sprint: vi.fn(), items: vi.fn(), logs: vi.fn(), submissions: vi.fn(), events: vi.fn(), people: vi.fn(), settings: vi.fn(), transaction: vi.fn(), session: { id: "snapshot" }, sessions: [] as unknown[] }));
vi.mock("mongoose", async importOriginal => { const actual = await importOriginal<typeof import("mongoose")>(); return { ...actual, default: { ...actual.default, connection: { transaction: m.transaction } } }; });
vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({ connectDb: m.connect }));
vi.mock("./work", () => ({ getSettings: async () => ({ timezone: "Asia/Kolkata", autoPauseHours: 10 }) }));
vi.mock("./models", () => ({ Project: { findById: m.project }, Sprint: { findOne: m.sprint }, WorkItem: { find: m.items }, TimeLog: { find: m.logs }, Submission: { find: m.submissions }, AuditLog: { find: m.events }, User: { find: m.people }, Settings: { findOne: m.settings } }));
import { loadSprintExport } from "./sprint-export-data";
import { buildSprintHoursReport } from "@/lib/domain/sprint-hours";
const project = new Types.ObjectId(), sprint = new Types.ObjectId(), item = new Types.ObjectId(), owner = new Types.ObjectId();
const pm = { id: String(new Types.ObjectId()), roles: ["product_manager"], isAdmin: false, isQa: false } as CurrentUser;
const query = <T,>(value: T) => ({ lean: async () => value, sort: () => query(value), session: (session: unknown) => { m.sessions.push(session); return query(value); } });
afterEach(() => vi.useRealTimers());
beforeEach(() => {
  vi.clearAllMocks();
  m.sessions = []; m.transaction.mockImplementation(async fn => fn(m.session)); m.settings.mockReturnValue(query({ timezone: "Asia/Kolkata", autoPauseHours: 10 }));
  m.project.mockReturnValue(query({ _id: project, code: "APP", name: "App", status: "active", memberIds: [] }));
  m.sprint.mockReturnValue(query({ _id: sprint, projectId: project, name: "Sprint 1", startDate: "2026-11-30", workingDates: ["2026-11-30"], durationDays: 1, developmentDays: 1, qaDays: 0, deploymentDays: 0 }));
  m.items.mockReturnValue(query([{ _id: item, projectId: project, sprintId: sprint, title: "Search", assigneeId: owner, parentId: null, status: "todo", estimateHours: 3 }]));
  m.logs.mockReturnValue(query([])); m.submissions.mockReturnValue(query([])); m.events.mockReturnValue(query([]));
  m.people.mockReturnValue(query([{ _id: owner, name: "Historical worker", username: "old", isActive: false, passwordEnc: "never-export" }]));
});
it.each([pm, { ...pm, roles: ["admin"], isAdmin: true }])("loads complete sprint data for a global viewer without membership", async user => {
  const result = await loadSprintExport(user, String(project), String(sprint));
  expect(result.items).toMatchObject([{ id: String(item), assigneeId: String(owner), title: "Search" }]);
  expect(result.people).toEqual([{ id: String(owner), name: "Historical worker", username: "old" }]);
  expect(m.sprint).toHaveBeenCalledWith({ _id: String(sprint), projectId: project });
  expect(m.items.mock.calls[0][0]).toEqual({ projectId: project, sprintId: sprint });
  expect(m.logs.mock.calls[0][0]).toEqual({ projectId: project, workItemId: { $in: [item] } });
  expect(m.submissions.mock.calls[0][0]).toEqual({ projectId: project, workItemId: { $in: [item] } });
  expect(m.people.mock.calls[0][0]).not.toHaveProperty("isActive");
  expect(m.people.mock.calls[0][1]).toEqual({ name: 1, username: 1 });
});
it.each(["member", "qa"])("rejects %s before any data read", async role => {
  await expect(loadSprintExport({ ...pm, roles: [role] }, String(project), String(sprint))).rejects.toMatchObject({ status: 403 });
  expect(m.connect).not.toHaveBeenCalled();
});
it("rejects missing projects and sprints belonging to another project", async () => {
  m.project.mockReturnValue(query(null));
  await expect(loadSprintExport(pm, String(project), String(sprint))).rejects.toMatchObject({ status: 404 });
  m.project.mockReturnValue(query({ _id: project })); m.sprint.mockReturnValue(query(null));
  await expect(loadSprintExport(pm, String(project), String(sprint))).rejects.toMatchObject({ status: 404 });
  expect(m.items).not.toHaveBeenCalled();
});
it("rejects malformed IDs before querying MongoDB", async () => {
  await expect(loadSprintExport(pm, "bad", String(sprint))).rejects.toMatchObject({ status: 400 });
  expect(m.connect).not.toHaveBeenCalled();
});
it("includes the project's calendar start and deadline for the tracking table", async () => {
  const startDate = new Date("2026-11-01T00:00:00Z"), deadline = new Date("2026-12-31T00:00:00Z");
  m.project.mockReturnValue(query({ _id: project, code: "APP", name: "App", status: "active", startDate, deadline }));
  expect((await loadSprintExport(pm, String(project), String(sprint))).project).toMatchObject({ startDate, deadline });
  expect(m.project).toHaveBeenCalledWith(String(project), { name: 1, code: 1, status: 1, startDate: 1, deadline: 1 });
});
it("reads all report records and settings through one read-only snapshot session", async () => {
  await loadSprintExport(pm, String(project), String(sprint));
  expect(m.transaction).toHaveBeenCalledWith(expect.any(Function), { readConcern: { level: "snapshot" }, readPreference: "primary" });
  expect(m.sessions).toHaveLength(8);
  expect(m.sessions.every(session => session === m.session)).toBe(true);
});

it("carries unanswered reminders from the database through to the exported totals", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-30T17:30:00Z"));
  m.logs.mockReturnValue(query([{ _id: new Types.ObjectId(), workItemId: item, userId: owner, kind: "dev", source: "timer", approvalStatus: "approved", workDate: "2026-11-30", startedAt: new Date("2026-11-30T14:30:00Z"), endedAt: null, durationMin: 0, confirmationRequestedAt: new Date("2026-11-30T16:30:00Z"), confirmedAt: null }]));
  const report = buildSprintHoursReport(await loadSprintExport(pm, String(project), String(sprint)));
  expect(report.logs[0]).toMatchObject({ runningHours: 2, effectiveEnd: new Date("2026-11-30T16:30:00Z"), timerState: "Cutoff reached" });
});
it("preserves historical workers, QA delivery records and completion evidence without exporting extra user fields", async () => {
  const qa = new Types.ObjectId(), at = new Date("2026-11-30T10:00:00Z");
  m.logs.mockReturnValue(query([{ _id: new Types.ObjectId(), workItemId: item, userId: owner, kind: "rework", source: "manual", approvalStatus: "pending", durationMin: 90, workDate: "2026-11-30", startedAt: new Date("2026-11-30T06:00:00Z"), endedAt: new Date("2026-11-30T07:30:00Z"), reason: "Fix validation", needsReview: true }]));
  m.submissions.mockReturnValue(query([{ _id: new Types.ObjectId(), workItemId: item, number: 2, developerId: owner, submittedAt: at, devHoursSinceLast: 1.5, qaRequired: true, qa: { userId: qa, result: "pass", at, qaHours: 0.5 }, commits: [{ url: "https://github.com/acme/app/commit/123", description: "Fix" }] }]));
  m.events.mockReturnValue(query([{ entityId: String(item), actorId: qa, action: "pass", at, before: { status: "in_qa" }, after: { status: "ready_for_prod" } }]));
  const result = await loadSprintExport(pm, String(project), String(sprint));
  expect(result.logs[0]).toMatchObject({ userId: String(owner), kind: "rework", approvalStatus: "pending", durationMin: 90, reason: "Fix validation" });
  expect(result.submissions[0]).toMatchObject({ developerId: String(owner), qa: { userId: String(qa), result: "pass", qaHours: 0.5 }, commits: [{ description: "Fix" }] });
  expect(result.events[0]).toMatchObject({ actorId: String(qa), fromStatus: "in_qa", toStatus: "ready_for_prod" });
  expect(m.people.mock.calls[0][0]._id.$in).toEqual(expect.arrayContaining([String(owner), String(qa)]));
  expect(JSON.stringify(result)).not.toContain("never-export");
});
