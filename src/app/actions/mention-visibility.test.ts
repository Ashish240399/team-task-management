// @vitest-environment node
import { expect, it, vi } from "vitest";
import { Types } from "mongoose";
const m = vi.hoisted(() => ({ actor: vi.fn(), users: vi.fn(), create: vi.fn(), item: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/db", () => ({ connectDb: vi.fn() }));
vi.mock("@/server/auth", () => ({ actor: m.actor, UserError: class extends Error {} }));
vi.mock("@/server/action", () => ({ run: async (fn: () => Promise<unknown>) => { try { return { ok: true, data: await fn() }; } catch (e) { return { ok: false, error: (e as Error).message }; } } }));
vi.mock("@/server/audit", () => ({ notify: vi.fn(), audit: vi.fn(), activity: vi.fn() }));
vi.mock("@/server/work", () => ({ assertCanViewItem: async () => ({ memberIds: [] }), loadItem: m.item }));
vi.mock("@/server/models", () => ({ User: { find: m.users }, Comment: { create: m.create } }));
import { addCommentAction } from "./items";
it.each(["admin", "member"])("authorizes mention recipients rather than the %s commenter's privilege", async (role) => {
  const users = [{ _id: new Types.ObjectId(), username: "owner", roles: ["member"] }, { _id: new Types.ObjectId(), username: "other", roles: ["member"] }, { _id: new Types.ObjectId(), username: "qa", roles: ["qa"] }, { _id: new Types.ObjectId(), username: "admin", roles: ["admin"] }];
  m.users.mockReturnValue({ lean: async () => users });
  m.actor.mockResolvedValue({ id: String(users[0]._id), name: "Owner", isAdmin: role === "admin", isQa: false, roles: [role] });
  m.item.mockResolvedValue({ _id: new Types.ObjectId(), projectId: new Types.ObjectId(), assigneeId: users[0]._id, title: "Private task" });
  expect(await addCommentAction(new Types.ObjectId().toString(), "@owner @other @qa @admin review please")).toMatchObject({ ok: true });
  expect(m.create.mock.lastCall?.[0].mentions).toEqual([String(users[0]._id), String(users[2]._id), String(users[3]._id)]);
});
