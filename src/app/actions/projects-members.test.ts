// @vitest-environment node
import { expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ project: vi.fn(), items: vi.fn(), users: vi.fn(), pause: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/server/planning-transaction", () => ({ withProjectPlanning: async (_: string, fn: () => Promise<unknown>) => fn(), withItemPlanning: async (_: string, fn: () => Promise<unknown>) => fn(), withDependencyPlanning: async (_: string, fn: () => Promise<unknown>) => fn() }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/db", () => ({ connectDb: vi.fn() }));
vi.mock("@/server/auth", () => ({ adminActor: async () => ({ id: "admin", name: "Admin" }), UserError: class extends Error {} }));
vi.mock("@/server/action", () => ({ run: async (fn: () => Promise<unknown>) => { try { return { ok: true, data: await fn() }; } catch (e) { return { ok: false, error: (e as Error).message }; } } }));
vi.mock("@/server/audit", () => ({ notify: vi.fn(), audit: vi.fn() }));
vi.mock("@/server/baseline", () => ({ saveBaseline: vi.fn() }));
vi.mock("@/server/planning", () => ({ getProjection: vi.fn() }));
vi.mock("@/server/work", () => ({ notifyWaitingQa: vi.fn(), pauseProjectTimers: m.pause }));
vi.mock("@/server/models", () => ({ Project: { findById: m.project }, WorkItem: { find: m.items }, User: { find: m.users } }));

import { updateProjectAction } from "./projects";

const lean = <T,>(v: T) => ({ lean: async () => v });
const edit = { name: "QA-TEST", status: "planning" as const, priority: "medium" as const, memberIds: ["111111111111111111111111"] };

it("BUG-06 refuses to remove a member who still has open items, naming them", async () => {
  const p = { _id: "p", name: "QA-TEST", status: "planning", priority: "medium", memberIds: ["111111111111111111111111", "222222222222222222222222"], save: vi.fn() };
  m.project.mockResolvedValue(p);
  m.items.mockReturnValue(lean([{ assigneeId: "222222222222222222222222" }, { assigneeId: "222222222222222222222222" }]));
  m.users.mockReturnValue(lean([{ _id: { toString: () => "222222222222222222222222" }, name: "test user1" }]));
  const r = await updateProjectAction("p", edit);
  expect(r).toEqual({ ok: false, error: expect.stringContaining("test user1 (2)") });
  expect(p.save).not.toHaveBeenCalled();
});

it("BUG-06 allows removing a member with no open items", async () => {
  const p = { _id: "p", name: "QA-TEST", status: "planning", priority: "medium", memberIds: ["111111111111111111111111", "222222222222222222222222"], baselineVersion: 1, save: vi.fn() };
  m.project.mockResolvedValue(p);
  m.items.mockReturnValue(lean([]));
  const r = await updateProjectAction("p", edit);
  expect(r.ok).toBe(true);
  expect(p.save).toHaveBeenCalled();
});

it("stops running work when an Active project is put On hold", async () => {
  const p = { _id: "p", name: "QA-TEST", status: "active", priority: "medium", memberIds: edit.memberIds, baselineVersion: 1, save: vi.fn() };
  m.project.mockResolvedValue(p); m.items.mockReturnValue(lean([]));
  expect(await updateProjectAction("p", { ...edit, status: "on_hold" })).toMatchObject({ ok: true });
  expect(m.pause).toHaveBeenCalledWith("p", "admin");
});
