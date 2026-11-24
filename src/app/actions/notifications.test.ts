// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ rows: [] as { _id: string; userId: string; isRead: boolean }[] }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/db", () => ({ connectDb: vi.fn() }));
vi.mock("@/server/auth", () => ({ actor: async () => ({ id: "me" }) }));
vi.mock("@/server/action", () => ({ run: async (fn: () => Promise<unknown>) => ({ ok: true, data: await fn() }) }));
vi.mock("@/server/queries", () => ({ unreadCount: async () => m.rows.filter(row => row.userId === "me" && !row.isRead).length }));
vi.mock("@/server/models", () => ({ Notification: { updateMany: async (filter: { userId: string; _id?: string | { $in: string[] } }) => {
  for (const row of m.rows) if (row.userId === filter.userId && (!filter._id || (typeof filter._id === "string" ? row._id === filter._id : filter._id.$in?.includes(row._id)))) row.isRead = true;
} } }));
import { markReadAction } from "./notifications";
beforeEach(() => { m.rows = [{ _id: "shown", userId: "me", isRead: false }, { _id: "new", userId: "me", isRead: false }, { _id: "other", userId: "someone", isRead: false }]; });
it("marks only displayed IDs and returns the remaining count without touching another user's notification", async () => {
  expect(await markReadAction(["shown", "other"] as never)).toEqual({ ok: true, data: 1 });
  expect(m.rows.map(row => row.isRead)).toEqual([true, false, false]);
});
it("an empty displayed set cannot accidentally mark everything read", async () => {
  expect(await markReadAction([] as never)).toEqual({ ok: true, data: 2 });
  expect(m.rows.every(row => !row.isRead)).toBe(true);
});
it("mark all reads only the signed-in user's notifications and returns zero", async () => {
  expect(await markReadAction()).toEqual({ ok: true, data: 0 });
  expect(m.rows.map(row => row.isRead)).toEqual([true, true, false]);
});
