// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { Types } from "mongoose";
import type { CurrentUser } from "./auth";
const m = vi.hoisted(() => ({ users: vi.fn(), logs: [] as { userId: Types.ObjectId; workDate: string; durationMin: number }[] }));
vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({ connectDb: vi.fn() }));
vi.mock("./work", () => ({ getSettings: async () => ({ timezone: "UTC", withinEstimateTolerancePct: 10 }) }));
vi.mock("./planning", () => ({ calendars: async () => ({ people, holidays: [] }) }));
vi.mock("./models", () => ({
  User: { find: m.users }, WorkItem: { find: () => query([]) }, Dependency: { find: () => query([]) }, Submission: { find: () => query([]) },
  TimeLog: { find: () => query(m.logs), distinct: async () => m.logs.map(row => row.userId), aggregate: async () => [] },
}));
import { scorecard, timesheet } from "./insights";
function query<T>(value: T) { return { lean: async () => value, sort: () => query(value) }; }
const devId = new Types.ObjectId(), pmId = new Types.ObjectId();
const people = [
  { id: String(devId), name: "Developer", roles: ["member"], workDays: [1, 2, 3, 4, 5], hoursPerDay: 8, leaves: [] },
  { id: String(pmId), name: "Product Manager", roles: ["product_manager"], workDays: [1, 2, 3, 4, 5], hoursPerDay: 8, leaves: [] },
];
const viewer = { id: String(pmId), roles: ["product_manager"], isAdmin: false, isQa: false } as CurrentUser;
beforeEach(() => { vi.clearAllMocks(); m.logs = []; m.users.mockImplementation(() => query([])); });
it("omits observer-only PMs from the team timesheet but preserves explicit profile views", async () => {
  expect((await timesheet(viewer, "2026-11-23", "2026-11-27")).rows.map(row => row.userId)).toEqual([String(devId)]);
  expect((await timesheet(viewer, "2026-11-23", "2026-11-27", String(pmId))).rows.map(row => row.userId)).toEqual([String(pmId)]);
});
it("includes a PM's historical logged time in the team timesheet", async () => {
  m.logs = [{ userId: pmId, workDate: "2026-11-23", durationMin: 60 }];
  expect((await timesheet(viewer, "2026-11-23", "2026-11-27")).rows.map(row => row.userId)).toEqual([String(devId), String(pmId)]);
});
it("requests scorecard workers excluding observers unless they have logged activity", async () => {
  await scorecard("2026-11-23", "2026-11-27");
  expect(m.users).toHaveBeenCalledWith({ isActive: true, $or: [{ roles: { $nin: ["admin", "product_manager"] } }, { _id: { $in: [] } }] }, { name: 1, roles: 1 });
});
