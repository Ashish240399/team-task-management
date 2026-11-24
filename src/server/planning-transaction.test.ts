// @vitest-environment node
import { expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ events: [] as string[], update: vi.fn(), transaction: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("mongoose", () => ({ default: { set: vi.fn(), connection: { transaction: m.transaction } } }));
vi.mock("./db", () => ({ connectDb: vi.fn() }));
vi.mock("./auth", () => ({ actor: async () => ({ isAdmin: true }), UserError: class extends Error {} }));
vi.mock("./models", () => ({ Project: { updateOne: m.update }, WorkItem: {}, Dependency: {} }));
import { withProjectPlanning, deferPlanningEffect } from "./planning-transaction";
it("takes the project write lock before validating work and defers external effects until commit", async () => {
  m.transaction.mockImplementation(async (fn) => { const result = await fn({ id: "session" }); m.events.push("commit"); return result; });
  m.update.mockImplementation(async () => { m.events.push("lock"); return { matchedCount: 1 }; });
  const result = await withProjectPlanning("p", async () => { m.events.push("validate/write"); deferPlanningEffect(async () => { m.events.push("push"); }); return "saved"; });
  expect(result).toBe("saved");
  expect(m.events).toEqual(["lock", "validate/write", "commit", "push"]);
  expect(m.update).toHaveBeenCalledWith({ _id: "p" }, { $inc: { planningVersion: 1 } }, { session: { id: "session" } });
});
