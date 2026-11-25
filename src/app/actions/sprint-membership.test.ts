// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { Types } from "mongoose";
const m = vi.hoisted(() => ({ project: vi.fn(), parent: vi.fn(), create: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/server/planning-transaction", () => ({ withProjectPlanning: async (_: string, fn: () => Promise<unknown>) => fn(), withItemPlanning: async (_: string, fn: () => Promise<unknown>) => fn(), withDependencyPlanning: async (_: string, fn: () => Promise<unknown>) => fn() }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/db", () => ({ connectDb: vi.fn() }));
vi.mock("@/server/auth", () => ({ actor: async () => ({ id: "admin", name: "Admin" }), adminActor: async () => ({ id: "admin", name: "Admin" }), UserError: class extends Error {} }));
vi.mock("@/server/action", () => ({ run: async (fn: () => Promise<unknown>) => { try { return { ok: true, data: await fn() }; } catch (e) { return { ok: false, error: (e as Error).message }; } } }));
vi.mock("@/server/audit", () => ({ activity: vi.fn(), audit: vi.fn(), notify: vi.fn() }));
vi.mock("@/server/work", () => ({ loadItem: m.parent, recomputeParent: vi.fn(), getSettings: vi.fn() }));
vi.mock("@/server/models", () => ({ Project: { findById: m.project }, WorkItem: { exists: async () => false, create: m.create }, TimeLog: { exists: async () => false }, Sprint: {}, User: { findById: () => ({ lean: async () => ({ isActive: true, roles: ["member"] }) }) }, Leave: {} }));
import { createItemAction } from "./items";
const projectId = new Types.ObjectId().toString();
const assigneeId = new Types.ObjectId().toString();
const input = { title: "Implement login", priority: "medium" as const, assigneeId, estimateHours: 4 };
beforeEach(() => {
  vi.clearAllMocks();
  m.project.mockReturnValue({ lean: async () => ({ memberIds: [new Types.ObjectId(assigneeId)], status: "planning" }) });
  m.create.mockResolvedValue({ id: "new", _id: "new", type: "task" });
});
it("rejects a task without sprint before persisting work", async () => {
  expect(await createItemAction(projectId, null, input)).toMatchObject({ ok: false, error: expect.stringMatching(/sprint/i) });
  expect(m.create).not.toHaveBeenCalled();
});
it("rejects a subtask whose parent belongs to a different project before persisting", async () => {
  m.parent.mockResolvedValue({ _id: new Types.ObjectId(), projectId: new Types.ObjectId(), estimateHours: 4 });
  expect(await createItemAction(projectId, new Types.ObjectId().toString(), input)).toMatchObject({ ok: false, error: expect.stringMatching(/project/i) });
  expect(m.create).not.toHaveBeenCalled();
});
