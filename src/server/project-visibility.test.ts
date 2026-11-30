// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { Types } from "mongoose";
const m = vi.hoisted(() => ({ item: vi.fn(), items: vi.fn(), parents: vi.fn(), project: vi.fn(), projection: vi.fn(), submissions: vi.fn(), issues: vi.fn() }));
const query = <T,>(value: T) => ({ lean: async () => value, sort: () => ({ lean: async () => value }) });
vi.mock("server-only", () => ({}));
vi.mock("@/server/db", () => ({ connectDb: vi.fn() }));
vi.mock("@/server/auth", () => ({ UserError: class extends Error {} }));
vi.mock("@/server/planning", () => ({ calendars: vi.fn(), getProjection: m.projection }));
vi.mock("@/server/models", () => ({ WorkItem: { findById: m.item, find: m.items, distinct: m.parents }, Project: { findById: m.project }, Sprint: { find: () => query([{ _id: "s1", name: "Sprint 1 — Accounts" }]) }, User: { find: () => query([]), findOne: () => ({ sort: () => query({ name: "Admin" }) }) }, TimeLog: { aggregate: async () => [] }, Submission: { find: m.submissions }, Issue: { find: m.issues }, Settings: {}, Leave: {}, Activity: {}, Comment: {}, Notification: {}, TimeCorrection: {}, Dependency: {}, AuditLog: {}, Baseline: { find: () => query([]) }, ChangeRequest: { find: () => query([]) } }));
import { itemDetail } from "./queries";
import { projectReport, projectPlan } from "./insights";
import type { CurrentUser } from "./auth";
const dev = { id: new Types.ObjectId().toString(), roles: ["member"], isAdmin: false, isQa: false } as CurrentUser;
const projectId = new Types.ObjectId();
const own = { _id: new Types.ObjectId(), projectId, sprintId: "s1", title: "My task", assigneeId: new Types.ObjectId(dev.id), estimateHours: 4, status: "todo", parentId: null, createdAt: new Date("2026-11-20") };
const other = { ...own, _id: new Types.ObjectId(), title: "Private task", assigneeId: new Types.ObjectId() };
beforeEach(() => {
  vi.clearAllMocks();
  m.project.mockReturnValue(query({ _id: projectId, memberIds: [dev.id], name: "Project", code: "P", deadline: new Date("2026-12-10") }));
  m.parents.mockResolvedValue([]);
  m.projection.mockResolvedValue({ projects: { [String(projectId)]: { finish: "2026-12-15", health: "will_miss" } }, items: { [String(own._id)]: { start: "2026-11-30", finish: "2026-12-01", remainingHours: 4, overEstimate: false }, [String(other._id)]: { finish: "2026-12-15" } }, input: { today: "2026-11-30", settings: { deadlineBufferDays: 1 }, items: [{ id: String(own._id), projectId: String(projectId), assigneeId: dev.id }, { id: String(other._id), projectId: String(projectId), assigneeId: String(other.assigneeId) }] } });
  m.item.mockReturnValue(query(other));
  m.items.mockImplementation((filter: { $or?: { assigneeId: string | null }[] }) => query(filter.$or ? [own, other].filter(item => filter.$or!.some(clause => String(item.assigneeId) === clause.assigneeId)) : [own, other]));
  m.submissions.mockReturnValue(query([]));
  m.issues.mockReturnValue(query([]));
});
it("refuses another developer's detail before fetching its private data", async () => {
  await expect(itemDetail(dev, String(other._id))).rejects.toThrow(/access/i);
  expect(m.submissions).not.toHaveBeenCalled();
});
it("excludes other developers' task rows from a project report", async () => {
  const report = await projectReport(dev, String(projectId));
  expect(report.rows.map((row) => row.title)).toEqual(["My task"]);
});
it("includes sprint identity in report rows so tasks stay traceable", async () => {
  const report = await projectReport(dev, String(projectId));
  expect(report.rows[0]).toMatchObject({ sprintId: "s1", sprintName: "Sprint 1 — Accounts" });
});
it("does not turn a parent whose children are private into a leaf report row", async () => {
  m.parents.mockResolvedValue([own._id]);
  expect((await projectReport(dev, String(projectId))).rows).toEqual([]);
});
it("scopes project finish and health to the developer's visible work", async () => {
  expect(await projectPlan(dev, String(projectId))).toMatchObject({ finish: "2026-12-01", health: "on_track" });
});
it("shows Product Managers every task and the full plan without project membership", async () => {
  const pm = { ...dev, roles: ["product_manager"] };
  m.project.mockReturnValue(query({ _id: projectId, memberIds: [], name: "Project", code: "P", deadline: new Date("2026-12-10") }));
  expect((await projectReport(pm, String(projectId))).rows.map(row => row.title)).toEqual(["My task", "Private task"]);
  expect(await projectPlan(pm, String(projectId))).toMatchObject({ finish: "2026-12-15", health: "will_miss" });
});
