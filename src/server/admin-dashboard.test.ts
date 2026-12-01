// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Types } from "mongoose";
import type { CurrentUser } from "./auth";

const m = vi.hoisted(() => ({
  users: vi.fn(),
  items: vi.fn(),
  logs: vi.fn(),
  settings: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({ connectDb: vi.fn() }));
vi.mock("./work", () => ({ getSettings: m.settings }));
vi.mock("./planning", () => ({ getProjection: async () => ({ items: {}, projects: {} }) }));
vi.mock("./models", () => {
  const empty = () => query([]);
  return {
    User: { find: m.users, findOne: () => query(null) },
    WorkItem: { find: m.items },
    TimeLog: { find: m.logs },
    Sprint: { find: empty },
    Issue: { distinct: async () => [] },
    Dependency: { find: empty, aggregate: async () => [] },
    Project: { find: empty },
  };
});

import { adminDashboard, projectCards } from "./queries";

function query<T>(rows: T) {
  return { lean: async () => rows, sort: () => query(rows), limit: () => query(rows) };
}

afterEach(() => vi.useRealTimers());

const userId = new Types.ObjectId();
const projectId = new Types.ObjectId();
const member = { _id: userId, name: "Developer", username: "developer", roles: ["member"], capacityHoursPerDay: 8 };
const first = { _id: new Types.ObjectId(), projectId, title: "Search" };
const second = { _id: new Types.ObjectId(), projectId, title: "Checkout" };
const timer = { userId, projectId, endedAt: null, durationMin: 0 };
const firstTimer = { ...timer, workItemId: first._id, kind: "dev", startedAt: new Date("2026-11-26T10:30:00Z") };
const secondTimer = { ...timer, workItemId: second._id, kind: "qa", startedAt: new Date("2026-11-26T10:45:00Z") };
const closed = { ...firstTimer, startedAt: new Date("2026-11-26T10:00:00Z"), endedAt: new Date("2026-11-26T10:20:00Z"), durationMin: 20 };
const admin: CurrentUser = { id: String(new Types.ObjectId()), name: "Admin", username: "admin", isAdmin: true, isQa: false, roles: ["admin"], capacityHoursPerDay: 8 };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-26T10:55:00Z"));
  m.settings.mockResolvedValue({ timezone: "UTC", autoPauseHours: 8 });
  m.users.mockImplementation((filter: { isActive?: boolean }) => query(filter.isActive ? [member] : []));
  m.items.mockImplementation((filter: { _id?: { $in: Types.ObjectId[] } }) => query([first, second].filter(item => filter._id?.$in.some(id => id.equals(item._id)))));
});

function mockLogs(running: (typeof firstTimer & { confirmationRequestedAt?: Date; confirmedAt?: Date })[], todayRows: (typeof firstTimer | typeof closed)[] = [...running, closed]) {
  m.logs.mockImplementation((filter: { source?: string; workDate?: string; startedAt?: { $gte: Date } }) => {
    if (filter.source === "timer") return query(running.filter(row => !filter.startedAt || row.startedAt >= filter.startedAt.$gte));
    return query(filter.workDate ? todayRows : []);
  });
}

it("shows each concurrent task and includes both segments in the person's live total", async () => {
  mockLogs([firstTimer, secondTimer]);
  const result = await adminDashboard(admin);
  expect(result.people).toEqual([expect.objectContaining({
    name: "Developer",
    state: "working",
    todayMin: 55,
    current: [
      { itemId: String(first._id), projectId: String(projectId), title: "Search", kind: "dev", startedAt: "2026-11-26T10:30:00.000Z" },
      { itemId: String(second._id), projectId: String(projectId), title: "Checkout", kind: "qa", startedAt: "2026-11-26T10:45:00.000Z" },
    ],
  })]);
});

it.each([
  ["2026-11-26T15:29:59Z", "break"],
  ["2026-11-26T15:30:00Z", "offline"],
  ["2026-11-26T17:30:00Z", "offline"],
])("shows an inactive developer at %s as %s without changing logged time", async (at, state) => {
  vi.setSystemTime(new Date(at));
  m.settings.mockResolvedValue({ timezone: "Asia/Kolkata", autoPauseHours: 8 });
  mockLogs([], [closed]);
  expect((await adminDashboard(admin)).people).toMatchObject([{ state, todayMin: 20, current: [] }]);
});

it("keeps a developer working after 9 PM when their timer is active", async () => {
  vi.setSystemTime(new Date("2026-11-26T16:00:00Z"));
  m.settings.mockResolvedValue({ timezone: "Asia/Kolkata", autoPauseHours: 8 });
  mockLogs([{ ...firstTimer, startedAt: new Date("2026-11-26T15:00:00Z") }], []);
  expect((await adminDashboard(admin)).people).toMatchObject([{ state: "working", todayMin: 60 }]);
});

it("excludes the unanswered hour from the dashboard before maintenance persists the pause", async () => {
  vi.setSystemTime(new Date("2026-11-26T17:30:00Z"));
  m.settings.mockResolvedValue({ timezone: "Asia/Kolkata", autoPauseHours: 8 });
  mockLogs([{ ...firstTimer, startedAt: new Date("2026-11-26T14:30:00Z"), confirmationRequestedAt: new Date("2026-11-26T16:30:00Z") }], []);
  expect((await adminDashboard(admin)).people).toMatchObject([{ state: "offline", todayMin: 120, current: [] }]);
});

it("queries all projects for Product Managers instead of applying membership", async () => {
  const { Project } = await import("./models");
  const find = vi.spyOn(Project, "find");
  await projectCards({ ...admin, isAdmin: false, roles: ["product_manager"] });
  expect(find).toHaveBeenCalledWith({ archived: false });
  find.mockRestore();
});

it("keeps observer-only PM accounts out of the idle workforce count", async () => {
  m.users.mockImplementation((filter: { isActive?: boolean }) => query(filter.isActive ? [{ ...member, roles: ["product_manager"] }] : []));
  mockLogs([], []);
  expect((await adminDashboard(admin)).people).toEqual([]);
});

it("counts the expired task through its own cutoff and lists only the fresh task", async () => {
  vi.setSystemTime(new Date("2026-11-26T10:15:00Z"));
  m.settings.mockResolvedValue({ timezone: "UTC", autoPauseHours: 2 });
  const expired = { ...firstTimer, startedAt: new Date("2026-11-26T08:00:00Z") };
  const active = { ...secondTimer, startedAt: new Date("2026-11-26T09:30:00Z") };
  mockLogs([expired, active], [expired, active]);
  const result = await adminDashboard(admin);
  expect(result.people[0]?.current.map(task => task.itemId)).toEqual([String(second._id)]);
  expect(result.people[0]?.todayMin).toBe(165);
});

it("shows an administrator's open task across midnight and counts only today's minutes", async () => {
  vi.setSystemTime(new Date("2026-11-26T19:00:00Z"));
  m.settings.mockResolvedValue({ timezone: "Asia/Kolkata", autoPauseHours: 8 });
  m.users.mockImplementation((filter: { isActive?: boolean }) => query(filter.isActive ? [{ ...member, name: "Admin", roles: ["admin"] }] : []));
  mockLogs([{ ...firstTimer, startedAt: new Date("2026-11-26T17:30:00Z") }], []);

  const result = await adminDashboard(admin);
  expect(result.today).toBe("2026-11-27");
  expect(result.people).toMatchObject([{
    name: "Admin", state: "working", todayMin: 30,
    current: [expect.objectContaining({ itemId: String(first._id), startedAt: "2026-11-26T17:30:00.000Z" })],
  }]);
});
