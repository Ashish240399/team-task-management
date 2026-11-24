// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ running: true, itemId: "task", rows: [] as { workItemId: string; userId: string; kind: string; approvalStatus: string; startedAt: Date; endedAt: Date | null }[] }));
vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({ connectDb: vi.fn() }));
vi.mock("./work", () => ({ getRunningLog: async () => m.running ? { workItemId: m.itemId, projectId: "project", kind: "dev", startedAt: new Date("2026-11-24T10:00:00Z") } : null }));
vi.mock("./models", () => ({
  WorkItem: { findById: () => ({ lean: async () => ({ title: "Validation" }) }) },
  Project: { findById: () => ({ lean: async () => ({ code: "APP" }) }) },
  TimeLog: { find: (filter: { workItemId: string; userId: string; kind: string; approvalStatus: string; endedAt: { $ne: null; $lte?: Date } }) => ({ lean: async () => m.rows.filter(row => row.workItemId === filter.workItemId && row.userId === filter.userId && row.kind === filter.kind && row.approvalStatus === filter.approvalStatus && row.endedAt !== filter.endedAt.$ne && (!filter.endedAt.$lte || (row.endedAt && row.endedAt <= filter.endedAt.$lte))) }) },
}));
import { runningTimer } from "./queries";
const user = { id: "dev" };
const segment = { workItemId: "task", userId: "dev", kind: "dev", approvalStatus: "approved", startedAt: new Date("2026-11-24T09:00:00Z"), endedAt: new Date("2026-11-24T09:30:05Z") };
beforeEach(() => { m.running = true; m.itemId = "task"; m.rows = [segment]; });
it("returns previously worked milliseconds while leaving the resumed segment start unchanged", async () => {
  expect(await runningTimer(user as never)).toMatchObject({ accumulatedMs: 1805000, startedAt: "2026-11-24T10:00:00.000Z" });
});
it("excludes other tasks, people, work types, pending entries, and the open segment", async () => {
  m.rows.push({ ...segment, workItemId: "other" }, { ...segment, userId: "other" }, { ...segment, kind: "qa" }, { ...segment, approvalStatus: "pending" }, { ...segment, approvalStatus: "rejected" }, { ...segment, endedAt: null });
  expect(await runningTimer(user as never)).toMatchObject({ accumulatedMs: 1805000 });
});
it("starts a different task at zero rather than carrying time across tasks", async () => {
  m.itemId = "other";
  expect(await runningTimer(user as never)).toMatchObject({ accumulatedMs: 0 });
});
it("has no running timer while paused", async () => {
  m.running = false;
  expect(await runningTimer(user as never)).toBeNull();
});
it("does not double count the current segment if another request pauses it during this read", async () => {
  m.rows.push({ ...segment, startedAt: new Date("2026-11-24T10:00:00Z"), endedAt: new Date("2026-11-24T10:05:00Z") });
  expect(await runningTimer(user as never)).toMatchObject({ accumulatedMs: 1805000, startedAt: "2026-11-24T10:00:00.000Z" });
});
