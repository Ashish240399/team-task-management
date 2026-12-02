// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import type { CurrentUser } from "./auth";
const m = vi.hoisted(() => ({
  active: [] as { workItemId: string; projectId: string; kind: string; startedAt: Date; confirmationRequestedAt?: Date }[],
  rows: [] as { workItemId: string; userId: string; kind: string; approvalStatus: string; startedAt: Date; endedAt: Date | null }[],
}));
vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({ connectDb: vi.fn() }));
vi.mock("./work", () => ({ getRunningLogs: async () => m.active }));
vi.mock("./models", () => ({
  WorkItem: { findById: (id: string) => ({ lean: async () => ({ title: id === "task" ? "Validation" : "Export" }) }) },
  Project: { findById: (id: string) => ({ lean: async () => ({ code: id === "project" ? "APP" : "TOOLS" }) }) },
  TimeLog: { find: (filter: { workItemId: string; userId: string; kind: string; approvalStatus: string; endedAt: { $ne: null; $lte?: Date } }) => ({ lean: async () => m.rows.filter(row => row.workItemId === filter.workItemId && row.userId === filter.userId && row.kind === filter.kind && row.approvalStatus === filter.approvalStatus && row.endedAt !== filter.endedAt.$ne && (!filter.endedAt.$lte || (row.endedAt && row.endedAt <= filter.endedAt.$lte))) }) },
}));
import { runningTimers } from "./queries";
const user: CurrentUser = { id: "dev", name: "Developer", username: "dev", roles: ["member"], isAdmin: false, isQa: false, capacityHoursPerDay: 8 };
const segment = { workItemId: "task", userId: "dev", kind: "dev", approvalStatus: "approved", startedAt: new Date("2026-11-24T09:00:00Z"), endedAt: new Date("2026-11-24T09:30:05Z") };
beforeEach(() => {
  m.active = [{ workItemId: "task", projectId: "project", kind: "dev", startedAt: new Date("2026-11-24T10:00:00Z") }];
  m.rows = [segment];
});
it("returns previously worked milliseconds while leaving the resumed segment start unchanged", async () => {
  expect(await runningTimers(user)).toMatchObject([{ accumulatedMs: 1805000, startedAt: "2026-11-24T10:00:00.000Z" }]);
});
it("excludes other tasks, people, work types, pending entries, and the open segment", async () => {
  m.rows.push({ ...segment, workItemId: "other" }, { ...segment, userId: "other" }, { ...segment, kind: "qa" }, { ...segment, approvalStatus: "pending" }, { ...segment, approvalStatus: "rejected" }, { ...segment, endedAt: null });
  expect(await runningTimers(user)).toMatchObject([{ accumulatedMs: 1805000 }]);
});
it("starts an untouched task at zero", async () => {
  m.active[0].workItemId = "other";
  expect(await runningTimers(user)).toMatchObject([{ accumulatedMs: 0 }]);
});
it("has no running timer while paused", async () => {
  m.active = [];
  expect(await runningTimers(user)).toEqual([]);
});

it("includes the confirmation deadline so the timer bar can offer a response", async () => {
  m.active[0].confirmationRequestedAt = new Date("2026-11-24T22:00:00Z");
  expect(await runningTimers(user)).toMatchObject([{ confirmationDeadline: "2026-11-24T23:00:00.000Z" }]);
});

it("does not run timer maintenance when a historical developer signs in as a read-only PM", async () => {
  const maintenance = vi.spyOn(await import("./work"), "getRunningLogs");
  expect(await runningTimers({ ...user, roles: ["product_manager"] })).toEqual([]);
  expect(maintenance).not.toHaveBeenCalled();
  maintenance.mockRestore();
});
it("does not double count the current segment if another request pauses it during this read", async () => {
  m.rows.push({ ...segment, startedAt: new Date("2026-11-24T10:00:00Z"), endedAt: new Date("2026-11-24T10:05:00Z") });
  expect(await runningTimers(user)).toMatchObject([{ accumulatedMs: 1805000, startedAt: "2026-11-24T10:00:00.000Z" }]);
});

it("returns every active task with its own exact accumulated history and segment start", async () => {
  m.active.push({ workItemId: "other", projectId: "reporting", kind: "qa", startedAt: new Date("2026-11-24T10:10:00Z") });
  m.rows.push(
    { ...segment, workItemId: "other", kind: "qa", startedAt: new Date("2026-11-24T10:00:00Z"), endedAt: new Date("2026-11-24T10:02:12Z") },
    { ...segment, startedAt: new Date("2026-11-24T10:00:00Z"), endedAt: new Date("2026-11-24T10:05:00Z") },
    { ...segment, workItemId: "auto-paused" },
  );
  expect(await runningTimers(user)).toEqual([
    { itemId: "task", title: "Validation", projectId: "project", projectCode: "APP", kind: "dev", startedAt: "2026-11-24T10:00:00.000Z", accumulatedMs: 1805000 },
    { itemId: "other", title: "Export", projectId: "reporting", projectCode: "TOOLS", kind: "qa", startedAt: "2026-11-24T10:10:00.000Z", accumulatedMs: 132000 },
  ]);
});
