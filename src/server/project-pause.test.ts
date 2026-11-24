// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ logs: [] as Record<string, unknown>[], item: { status: "in_progress", estimateHours: 0, parentId: null, save: vi.fn() } }));
vi.mock("server-only", () => ({}));
vi.mock("./auth", () => ({ UserError: class extends Error {} }));
vi.mock("./audit", () => ({ audit: vi.fn(), activity: vi.fn(), notify: vi.fn() }));
vi.mock("./models", () => ({ TimeLog: { find: async (filter: { projectId: string }) => m.logs.filter(log => log.projectId === filter.projectId && !log.endedAt) }, WorkItem: { findById: async () => m.item }, Settings: { findOne: () => ({ lean: async () => null }) }, Project: {}, Sprint: {}, User: {}, Submission: {}, Issue: {}, Dependency: {} }));
import { pauseProjectTimers } from "./work";
afterEach(() => vi.useRealTimers());
it("ends an inactive project's running timer and pauses its task without touching another project", async () => {
  vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-24T10:00:00Z"));
  const log = { projectId: "project", workItemId: "item", userId: "dev", kind: "dev", startedAt: new Date("2026-11-24T09:00:00Z"), endedAt: null, durationMin: 0, save: async () => {}, toObject: () => ({}) };
  const other = { ...log, projectId: "other" };
  m.logs = [log, other]; m.item.status = "in_progress";
  await pauseProjectTimers("project", "admin");
  expect(log.endedAt).toEqual(new Date("2026-11-24T10:00:00Z"));
  expect(log.durationMin).toBe(60); expect(m.item.status).toBe("paused");
  expect(other.endedAt).toBeNull();
});
