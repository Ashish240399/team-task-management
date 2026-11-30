// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { Types } from "mongoose";
const m = vi.hoisted(() => ({ activities: [] as Record<string, unknown>[], blockers: [] as { _id: Types.ObjectId; title: string; status: string }[] }));
const query = <T,>(value: T) => ({ lean: async () => value, sort() { return this; }, limit() { return this; } });
const devId = new Types.ObjectId();
const itemId = new Types.ObjectId();
const projectId = new Types.ObjectId();
const item = { _id: itemId, projectId, assigneeId: devId, title: "My task", type: "task", parentId: null, status: "todo", estimateHours: 4, createdAt: new Date("2026-11-24"), blockedByItemIds: [] as Types.ObjectId[] };
vi.mock("server-only", () => ({}));
vi.mock("@/server/db", () => ({ connectDb: vi.fn() }));
vi.mock("@/server/auth", () => ({ UserError: class extends Error {} }));
vi.mock("@/server/planning", () => ({ calendars: vi.fn(), getProjection: async () => ({ items: {} }) }));
vi.mock("@/server/work", () => ({ assertCanViewItem: async () => ({ memberIds: [devId], code: "P", name: "Project" }), getSettings: async () => ({ timezone: "Asia/Kolkata" }) }));
vi.mock("@/server/models", () => ({
  WorkItem: { findById: () => query(item), find: (filter: { _id?: { $in?: Types.ObjectId[] } }) => query(filter._id?.$in?.some((id) => m.blockers.some((b) => b._id.equals(id))) ? m.blockers : []), distinct: async () => [] },
  ChangeRequest: { distinct: async () => [] }, Project: { distinct: async () => [], find: () => query([{ _id: projectId, status: "active", startDate: new Date("2026-01-01") }]) },
  User: { find: () => query([]), findOne: () => query({ name: "Admin" }) },
  Activity: { find: () => query(m.activities) }, TimeLog: { find: () => query([]), aggregate: async () => [] },
  Sprint: { find: () => query([]) }, Submission: { find: () => query([]) }, Dependency: { find: () => query([]) },
  Comment: { find: () => query([]) }, TimeCorrection: { find: () => query([]) }, Issue: { find: () => query([]) },
}));
import { itemDetail } from "./queries";
import type { CurrentUser } from "./auth";
const dev = { id: String(devId), roles: ["member"], isAdmin: false, isQa: false } as CurrentUser;
const adminId = new Types.ObjectId();
beforeEach(() => { m.activities = []; m.blockers = []; item.blockedByItemIds = []; });
const setActivity = (text: string) => { m.activities = [{ _id: new Types.ObjectId(), actorId: adminId, workItemId: itemId, text, createdAt: new Date("2026-11-24") }]; };

it.each(["changed estimate 4 h → 6 h", "reassigned to Dev Two", "approved this subtask (est 6 h)"])("shows safe admin activity on a visible item: %s", async (text) => {
  setActivity(text);
  expect((await itemDetail(dev, String(itemId))).activity[0].text).toBe(text);
});

it.each(['proposed a subtask "Hidden API"', 'set “blocked by” “Hidden API”', 'raised a dependency on Dev Two: "Hidden API"'])("keeps other-item activity private: %s", async (text) => {
  setActivity(text);
  expect((await itemDetail(dev, String(itemId))).activity[0].text).not.toContain("Hidden API");
});

it("shows estimate changes through a change request without revealing its project-wide title", async () => {
  setActivity("re-estimated 4 h → 6 h via “Hidden project scope”");
  expect((await itemDetail(dev, String(itemId))).activity[0].text).toBe("re-estimated 4 h → 6 h via a change request");
});

it("keeps complete activity for administrators", async () => {
  setActivity('proposed a subtask "Hidden API"');
  expect((await itemDetail({ ...dev, isAdmin: true }, String(itemId))).activity[0].text).toContain("Hidden API");
});

it("keeps complete activity and planning snapshots for a read-only Product Manager", async () => {
  setActivity('proposed a subtask "Hidden API"');
  const fixture = item as typeof item & { originalPlan?: unknown };
  fixture.originalPlan = { estimateHours: 80 };
  try {
    const detail = await itemDetail({ ...dev, roles: ["product_manager"] }, String(itemId));
    expect(detail.activity[0].text).toBe('proposed a subtask "Hidden API"');
    expect(detail.item).toHaveProperty("originalPlan", { estimateHours: 80 });
    expect(detail.can).toMatchObject({ readOnly: true, admin: false, work: false, qa: false, recordQa: false, raise: false, propose: false, reschedule: false, fixIssues: false, qaIssues: false, logIssue: false });
  } finally { delete fixture.originalPlan; }
});

it("shows blocker activity when every referenced title is visible", async () => {
  m.blockers = [{ _id: new Types.ObjectId(), title: "API", status: "todo" }];
  item.blockedByItemIds = [m.blockers[0]._id];
  setActivity('set “blocked by” “API”');
  expect((await itemDetail(dev, String(itemId))).activity[0].text).toBe('set “blocked by” “API”');
});

it("does not expose parent or hidden sibling planning snapshots to a developer", async () => {
  const fixture = item as typeof item & { proposalDecision?: unknown; originalPlan?: unknown; proposalRequest?: unknown };
  fixture.proposalDecision = { before: { estimateHours: 80 }, after: { impact: { resultingHours: 100 } } };
  fixture.originalPlan = { estimateHours: 80 };
  fixture.proposalRequest = { title: "My request", estimateHours: 4 };
  try {
    const detail = await itemDetail(dev, String(itemId));
    expect(detail.item).not.toHaveProperty("proposalDecision");
    expect(detail.item).not.toHaveProperty("originalPlan");
    expect(detail.item.proposalRequest).toMatchObject({ title: "My request", estimateHours: 4 });
  } finally { delete fixture.proposalDecision; delete fixture.originalPlan; delete fixture.proposalRequest; }
});

it("masks ambiguous blocker activity containing an embedded quote in a hidden title", async () => {
  m.blockers = [{ _id: new Types.ObjectId(), title: "API", status: "todo" }];
  item.blockedByItemIds = [m.blockers[0]._id, new Types.ObjectId()];
  setActivity('set “blocked by” “API”, “API” for confidential customer”');
  expect((await itemDetail(dev, String(itemId))).activity[0].text).toBe("Task dependencies updated.");
});
