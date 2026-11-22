// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { Types } from "mongoose";

const m = vi.hoisted(() => ({ find: vi.fn(), del: vi.fn(), user: { id: "", isAdmin: false } }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/db", () => ({ connectDb: vi.fn() }));
vi.mock("@/server/auth", () => ({ actor: async () => m.user, adminActor: vi.fn(), UserError: class extends Error {} }));
vi.mock("@/server/action", () => ({ run: async (fn: () => Promise<unknown>) => { try { return { ok: true, data: await fn() }; } catch (e) { return { ok: false, error: (e as Error).message }; } } }));
vi.mock("@/server/audit", () => ({ notify: vi.fn(), audit: vi.fn(), activity: vi.fn() }));
vi.mock("@/server/work", () => ({ assertCanView: vi.fn(), loadItem: vi.fn(), recomputeParent: vi.fn() }));
vi.mock("@/server/models", () => ({ Comment: { findById: m.find, deleteOne: m.del }, Dependency: {}, Project: {}, TimeLog: {}, User: {}, WorkItem: {} }));

import { deleteCommentAction, editCommentAction } from "./items";

const author = new Types.ObjectId();
const cid = new Types.ObjectId().toString();
const comment = () => ({ _id: cid, id: cid, authorId: author, body: "old", editedAt: null as Date | null, save: vi.fn() });
beforeEach(() => vi.clearAllMocks());

it("BUG-53 the author can edit their comment; others can't", async () => {
  const c = comment();
  m.find.mockResolvedValue(c);
  m.user = { id: author.toString(), isAdmin: false };
  expect((await editCommentAction(cid, "new text")).ok).toBe(true);
  expect(c.body).toBe("new text");
  expect(c.editedAt).toBeInstanceOf(Date);
  m.user = { id: new Types.ObjectId().toString(), isAdmin: true };
  expect(await editCommentAction(cid, "admin text")).toEqual({ ok: false, error: "You can only edit your own comments." });
});

it("BUG-53 the author or admin can delete; another member can't", async () => {
  m.find.mockResolvedValue(comment());
  m.user = { id: new Types.ObjectId().toString(), isAdmin: false };
  expect((await deleteCommentAction(cid)).ok).toBe(false);
  m.user = { id: new Types.ObjectId().toString(), isAdmin: true };
  expect((await deleteCommentAction(cid)).ok).toBe(true);
  expect(m.del).toHaveBeenCalled();
});
