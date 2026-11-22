// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ findOne: vi.fn(), create: vi.fn(), del: vi.fn(), notify: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/db", () => ({ connectDb: vi.fn() }));
vi.mock("@/server/auth", () => ({ actor: vi.fn(), adminActor: async () => ({ id: "admin" }), UserError: class extends Error {} }));
vi.mock("@/server/action", () => ({ run: async (fn: () => Promise<unknown>) => { try { return { ok: true, data: await fn() }; } catch (e) { return { ok: false, error: (e as Error).message }; } } }));
vi.mock("@/server/audit", () => ({ notify: m.notify, audit: vi.fn(), activity: vi.fn() }));
vi.mock("@/server/work", () => ({ loadItem: vi.fn() }));
vi.mock("@/server/models", () => ({ Leave: { findOne: m.findOne, create: m.create, findByIdAndDelete: m.del }, Dependency: {}, PushSubscription: {}, Settings: {}, Submission: {}, User: {}, WorkItem: {} }));

import { addLeaveAction, deleteLeaveAction } from "./admin";

const uid = "64b7f0c2a1b2c3d4e5f60718";
beforeEach(() => vi.clearAllMocks());

it("BUG-61 rejects leave that overlaps existing leave", async () => {
  m.findOne.mockReturnValue({ lean: async () => ({ from: "2026-11-24", to: "2026-11-26" }) });
  const r = await addLeaveAction({ userId: uid, from: "2026-11-25", to: "2026-11-25", note: "" });
  expect(r).toEqual({ ok: false, error: "That overlaps leave already set for 24 Nov → 26 Nov." });
  expect(m.create).not.toHaveBeenCalled();
});

it("BUG-47 removing leave notifies the person with readable dates", async () => {
  m.del.mockReturnValue({ lean: async () => ({ userId: { toString: () => uid }, from: "2026-11-24", to: "2026-11-24" }) });
  expect((await deleteLeaveAction("l1")).ok).toBe(true);
  expect(m.notify).toHaveBeenCalledWith([uid], expect.objectContaining({ text: expect.stringContaining("Leave removed: 24 Nov") }), "admin");
});
