// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { Types } from "mongoose";
const m = vi.hoisted(() => ({ created: vi.fn(), save: vi.fn(), correction: vi.fn(), status: "active", locked: false, logs: [] as { _id: string; workItemId: string; startedAt: Date; endedAt: Date }[] }));
const itemId = "64b000000000000000000004";
vi.mock("server-only", () => ({}));
vi.mock("@/server/planning-transaction", () => ({ withItemPlanning: async (_: string, fn: () => Promise<unknown>) => { m.locked = true; try { return await fn(); } finally { m.locked = false; } }, withTimeLogPlanning: async (_: string, fn: () => Promise<unknown>) => fn(), withTimeCorrectionPlanning: async (_: string, fn: () => Promise<unknown>) => fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/db", () => ({ connectDb: vi.fn() }));
vi.mock("@/server/auth", () => ({ actor: async () => ({ id: "64b000000000000000000001", isAdmin: true, roles: ["admin"] }), adminActor: async () => ({ id: "64b000000000000000000001", isAdmin: true, roles: ["admin"] }), UserError: class extends Error {} }));
vi.mock("@/server/action", () => ({ run: async (fn: () => Promise<unknown>) => { try { return { ok: true, data: await fn() }; } catch (error) { return { ok: false, error: (error as Error).message }; } } }));
vi.mock("@/server/audit", () => ({ audit: vi.fn(), activity: vi.fn(), notify: vi.fn() }));
vi.mock("@/server/work", () => ({ loadItem: async () => ({ _id: "64b000000000000000000004", projectId: "project", sprintId: "sprint", assigneeId: new Types.ObjectId("64b000000000000000000001"), isProposed: false, submissionCount: 0 }), assertCanView: vi.fn(), assertCanViewItem: vi.fn(), getSettings: async () => ({ timezone: "Asia/Kolkata" }) }));
vi.mock("@/server/models", () => ({
  Project: { findById: () => ({ lean: async () => ({ status: m.status, startDate: new Date("2026-11-01") }) }) },
  Sprint: { findById: () => ({ lean: async () => ({ projectId: "project", startDate: "2026-11-24" }) }) },
  Settings: { findOne: () => ({ lean: async () => ({ timezone: "Asia/Kolkata" }) }) },
  TimeLog: { create: m.created, find: (filter: { workItemId?: string }) => ({ lean: async () => m.logs.filter(log => !filter.workItemId || log.workItemId === filter.workItemId) }), findById: () => {
    const row = { id: "log", workItemId: "64b000000000000000000004", userId: new Types.ObjectId("64b000000000000000000001"), startedAt: new Date("2026-11-24T04:00:00Z"), endedAt: new Date("2026-11-24T05:00:00Z"), approvalStatus: "pending", save: m.save, toObject: () => ({}) };
    return Object.assign(Promise.resolve(row), { lean: async () => row });
  } },
  TimeCorrection: { exists: async () => false, create: m.correction }, User: { find: () => ({ lean: async () => [] }) },
}));
import { addManualEntryAction, requestCorrectionAction, adminEditLogAction, decideManualEntryAction } from "./time";
const input = { date: "2026-11-23", start: "09:00", end: "10:00", reason: "Forgot timer" };
beforeEach(() => { vi.clearAllMocks(); m.status = "active"; m.logs = []; });
it("rejects manual time before the sprint start without creating a time log", async () => {
  expect(await addManualEntryAction({ itemId, ...input })).toMatchObject({ ok: false, error: expect.stringMatching(/Sprint starts/) });
  expect(m.created).not.toHaveBeenCalled();
});
it("rejects a correction request that backdates work before the sprint", async () => {
  expect(await requestCorrectionAction("log", input)).toMatchObject({ ok: false, error: expect.stringMatching(/Sprint starts/) });
  expect(m.correction).not.toHaveBeenCalled();
});
it("rejects a direct admin edit that backdates work before the sprint", async () => {
  expect(await adminEditLogAction("log", input)).toMatchObject({ ok: false, error: expect.stringMatching(/Sprint starts/) });
  expect(m.save).not.toHaveBeenCalled();
});
it("rechecks project eligibility when approving an older pending manual entry", async () => {
  m.status = "planning";
  expect(await decideManualEntryAction("log", true)).toMatchObject({ ok: false, error: expect.stringMatching(/Active/) });
  expect(m.save).not.toHaveBeenCalled();
});
it("serializes eligible manual time with project status and schedule changes", async () => {
  m.created.mockImplementation(async () => { if (!m.locked) throw new Error("Time write outside the project transaction"); });
  expect(await addManualEntryAction({ itemId, ...input, date: "2026-11-24" })).toMatchObject({ ok: true });
});

const validInput = { ...input, date: "2026-11-24" };
const timeActions = [
  () => addManualEntryAction({ itemId, ...validInput }),
  () => requestCorrectionAction("log", validInput),
  () => adminEditLogAction("log", validInput),
];
it.each(timeActions)("allows overlapping time on a different concurrently worked task (%#)", async (action) => {
  m.logs = [{ _id: "other-log", workItemId: "64b000000000000000000005", startedAt: new Date("2026-11-24T04:00:00Z"), endedAt: new Date("2026-11-24T05:00:00Z") }];
  expect(await action()).toMatchObject({ ok: true });
});
it.each(timeActions)("still rejects duplicate overlapping time on the same task (%#)", async (action) => {
  m.logs = [{ _id: "other-log", workItemId: itemId, startedAt: new Date("2026-11-24T04:00:00Z"), endedAt: new Date("2026-11-24T05:00:00Z") }];
  expect(await action()).toMatchObject({ ok: false, error: expect.stringMatching(/overlaps/) });
});
