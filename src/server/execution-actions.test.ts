// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { Types } from "mongoose";
const m = vi.hoisted(() => ({ status: "planning", locked: false, save: vi.fn(), logs: vi.fn(), submit: vi.fn() }));
const id = "64b000000000000000000001";
const itemId = "64b000000000000000000004";
vi.mock("server-only", () => ({}));
vi.mock("./auth", () => ({ actor: async () => ({ id: "64b000000000000000000001", roles: ["admin"], isAdmin: true, isQa: true }), UserError: class extends Error {} }));
vi.mock("./db", () => ({ connectDb: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("./queries", () => ({ itemDetail: vi.fn(), runningTimer: vi.fn() }));
vi.mock("./action", () => ({ run: async (fn: () => Promise<unknown>) => { try { return { ok: true, data: await fn() }; } catch (error) { return { ok: false, error: (error as Error).message }; } } }));
vi.mock("./planning-transaction", () => ({ withItemPlanning: async (_: string, fn: () => Promise<unknown>) => { m.locked = true; try { return await fn(); } finally { m.locked = false; } } }));
vi.mock("./audit", () => ({ audit: vi.fn(), activity: vi.fn(), notify: vi.fn() }));
vi.mock("./models", () => ({
  Project: { findById: () => ({ lean: async () => ({ _id: "64b000000000000000000002", status: m.status, startDate: new Date("2026-11-01"), memberIds: ["64b000000000000000000001"] }) }) },
  Sprint: { findById: () => ({ lean: async () => ({ projectId: "64b000000000000000000002", startDate: "2026-11-02" }) }) },
  WorkItem: { findById: async () => ({ _id: new Types.ObjectId("64b000000000000000000004"), id: "work", projectId: "64b000000000000000000002", sprintId: "64b000000000000000000003", assigneeId: new Types.ObjectId("64b000000000000000000001"), status: "in_progress", branch: "feature/test", isProposed: false, save: m.save }), exists: async () => false, find: () => ({ lean: async () => [] }) },
  Settings: { findOne: () => ({ lean: async () => ({ timezone: "Asia/Kolkata" }) }) },
  TimeLog: { findOne: async () => null, create: m.logs }, Submission: { find: () => ({ lean: async () => [] }), create: m.submit }, Issue: { find: () => ({ lean: async () => [] }) }, User: {}, Dependency: {},
}));
import { completeWork, startTimer, startQa, overrideStatus } from "./work";
import { startTimerAction } from "@/app/actions/work";
const user = { id, name: "Dev", roles: ["admin"], isAdmin: true, isQa: true };
beforeEach(() => { vi.clearAllMocks(); m.status = "planning"; });
it.each(["planning", "on_hold", "completed", "cancelled"])("blocks direct task start in a %s project before any writes", async (status) => {
  m.status = status;
  await expect(startTimer(user as never, itemId)).rejects.toThrow(/Active/);
  expect(m.save).not.toHaveBeenCalled(); expect(m.logs).not.toHaveBeenCalled();
});
it("blocks direct completion without creating a submission", async () => {
  await expect(completeWork(user as never, itemId, { commits: [], qaReady: false })).rejects.toThrow(/Active/);
  expect(m.submit).not.toHaveBeenCalled(); expect(m.save).not.toHaveBeenCalled();
});
it("blocks QA start before mutating the task", async () => {
  await expect(startQa(user as never, itemId)).rejects.toThrow(/Active/);
  expect(m.save).not.toHaveBeenCalled();
});
it("blocks an admin completion override before the project starts", async () => {
  await expect(overrideStatus(user as never, itemId, "ready_for_prod", "Import finished work")).rejects.toThrow(/Active/);
  expect(m.save).not.toHaveBeenCalled();
});
it("creates a timer only while holding the project's shared mutation lock", async () => {
  m.status = "active";
  m.logs.mockImplementation(async () => { if (!m.locked) throw new Error("Timer write outside the project transaction"); });
  expect(await startTimerAction(itemId)).toMatchObject({ ok: true, data: { needsConfirm: false } });
  expect(m.logs).toHaveBeenCalled();
});
