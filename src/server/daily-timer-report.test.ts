// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Types } from "mongoose";
import type { CurrentUser } from "./auth";

const m = vi.hoisted(() => ({ logs: [] as Record<string, unknown>[] }));
vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({ connectDb: vi.fn() }));
vi.mock("./work", () => ({ getSettings: async () => ({ timezone: "Asia/Kolkata", autoPauseHours: 10 }) }));
vi.mock("./planning", () => ({ calendars: async () => ({ people: [], holidays: [] }) }));
vi.mock("./models", () => ({
  User: { findById: () => ({ lean: async () => ({ _id: userId, name: "Developer", capacityHoursPerDay: 8 }) }) },
  TimeLog: { find: () => ({ sort: () => ({ lean: async () => m.logs }) }) },
  WorkItem: { find: () => ({ lean: async () => [{ _id: itemId, projectId, title: "Late work" }] }) },
  Project: { find: () => ({ lean: async () => [{ _id: projectId, code: "APP" }] }) },
}));
import { dailyWorkReport } from "./queries";

const userId = new Types.ObjectId(), itemId = new Types.ObjectId(), projectId = new Types.ObjectId();
const user = { id: String(userId), roles: ["member"], isAdmin: false, isQa: false } as CurrentUser;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-30T17:30:00Z"));
  m.logs = [{ workItemId: itemId, startedAt: new Date("2026-11-30T14:30:00Z"), endedAt: null, durationMin: 0, kind: "dev", source: "timer", confirmationRequestedAt: new Date("2026-11-30T16:30:00Z") }];
});
afterEach(() => vi.useRealTimers());

it("ends the daily report at 10 PM for an unanswered timer even before cleanup writes it", async () => {
  const result = await dailyWorkReport(user, user.id, "2026-11-30");
  expect(result.report.workedMin).toBe(120);
  expect(result.segments).toMatchObject([{ endedAt: "2026-11-30T16:30:00.000Z", durationMin: 120, running: false }]);
});

it("keeps confirmed late work in daily totals", async () => {
  m.logs[0].confirmedAt = new Date("2026-11-30T17:00:00Z");
  m.logs[0].confirmationRequestedAt = null;
  const result = await dailyWorkReport(user, user.id, "2026-11-30");
  expect(result.report.workedMin).toBe(180);
  expect(result.segments).toMatchObject([{ durationMin: 180, running: true }]);
});
