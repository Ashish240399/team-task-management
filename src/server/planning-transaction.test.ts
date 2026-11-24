// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ events: [] as string[], update: vi.fn(), transaction: vi.fn(), set: vi.fn(), actor: vi.fn(), item: vi.fn(), dependency: vi.fn(), log: vi.fn(), correction: vi.fn(), issue: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("mongoose", () => ({ default: { set: m.set, connection: { transaction: m.transaction } } }));
vi.mock("./db", () => ({ connectDb: vi.fn() }));
vi.mock("./auth", () => ({ actor: m.actor, UserError: class extends Error {} }));
vi.mock("./models", () => ({ Project: { updateOne: m.update }, WorkItem: { findById: m.item }, Dependency: { findById: m.dependency }, TimeLog: { findById: m.log }, TimeCorrection: { findById: m.correction }, Issue: { findById: m.issue } }));
import { withMutationTransaction, withProjectPlanning, withItemPlanning, withDependencyPlanning, withTimeLogPlanning, withTimeCorrectionPlanning, withIssuePlanning, deferPlanningEffect } from "./planning-transaction";

beforeEach(() => {
  vi.resetAllMocks();
  m.events = [];
  m.actor.mockResolvedValue({ id: "user", isAdmin: true });
  m.update.mockResolvedValue({ matchedCount: 1 });
  m.transaction.mockImplementation(async (fn) => {
    m.events.push("begin");
    try {
      const result = await fn({ id: "session" });
      m.events.push("commit");
      return result;
    } catch (error) {
      m.events.push("abort");
      throw error;
    }
  });
  m.item.mockReturnValue({ lean: async () => ({ projectId: "p" }) });
  m.dependency.mockReturnValue({ lean: async () => ({ projectId: "p" }) });
  for (const find of [m.log, m.correction, m.issue]) find.mockReturnValue({ lean: async () => ({ workItemId: "i" }) });
});
it("takes the project write lock before validating work and defers external effects until commit", async () => {
  m.transaction.mockImplementation(async (fn) => { const result = await fn({ id: "session" }); m.events.push("commit"); return result; });
  m.update.mockImplementation(async () => { m.events.push("lock"); return { matchedCount: 1 }; });
  const result = await withProjectPlanning("p", async () => { m.events.push("validate/write"); deferPlanningEffect(async () => { m.events.push("push"); }); return "saved"; });
  expect(result).toBe("saved");
  expect(m.events).toEqual(["lock", "validate/write", "commit", "push"]);
  expect(m.update).toHaveBeenCalledWith({ _id: "p" }, { $inc: { planningVersion: 1 } }, { session: { id: "session" } });
});

it("starts a general mutation transaction and flushes its effects only after commit", async () => {
  expect(deferPlanningEffect(async () => undefined)).toBe(false);
  const value = await withMutationTransaction(async () => {
    m.events.push("snapshot/write");
    expect(deferPlanningEffect(async () => { m.events.push("push"); })).toBe(true);
    expect(m.events).toEqual(["begin", "snapshot/write"]);
    return { saved: true };
  });
  expect(value).toEqual({ saved: true });
  expect(m.events).toEqual(["begin", "snapshot/write", "commit", "push"]);
  expect(m.set).toHaveBeenCalledWith("transactionAsyncLocalStorage", true);
  expect(deferPlanningEffect(async () => undefined)).toBe(false);
});

it("reuses one outer transaction and session for nested planning and mutation wrappers", async () => {
  const result = await withMutationTransaction(async () => {
    deferPlanningEffect(async () => { m.events.push("outer push"); });
    const nested = await withProjectPlanning("p", () => withMutationTransaction(async () => {
      m.events.push("nested write");
      deferPlanningEffect(async () => { m.events.push("nested push"); });
      return "saved";
    }));
    expect(m.events).toEqual(["begin", "nested write"]);
    return nested;
  });
  expect(result).toBe("saved");
  expect(m.transaction).toHaveBeenCalledTimes(1);
  expect(m.update).toHaveBeenCalledExactlyOnceWith({ _id: "p" }, { $inc: { planningVersion: 1 } }, { session: { id: "session" } });
  expect(m.events).toEqual(["begin", "nested write", "commit", "outer push", "nested push"]);
});

it("aborts the outer transaction and discards every queued effect after a nested failure", async () => {
  await expect(withMutationTransaction(async () => {
    deferPlanningEffect(async () => { m.events.push("outer push"); });
    return withProjectPlanning("p", async () => {
      deferPlanningEffect(async () => { m.events.push("nested push"); });
      throw new Error("write failed");
    });
  })).rejects.toThrow("write failed");
  expect(m.transaction).toHaveBeenCalledTimes(1);
  expect(m.events).toEqual(["begin", "abort"]);
  expect(deferPlanningEffect(async () => undefined)).toBe(false);
});

it("discards effects when committing the outer transaction fails", async () => {
  m.transaction.mockImplementation(async fn => {
    await fn({ id: "session" });
    throw new Error("commit failed");
  });
  await expect(withMutationTransaction(async () => {
    deferPlanningEffect(async () => { m.events.push("push"); });
    return "saved";
  })).rejects.toThrow("commit failed");
  expect(m.events).toEqual([]);
});

it("flushes only the successful transaction attempt's effects after a database retry", async () => {
  let attempt = 0;
  m.transaction.mockImplementation(async fn => {
    await fn({ id: "session" });
    m.events.push("retry");
    const result = await fn({ id: "session" });
    m.events.push("commit");
    return result;
  });
  const result = await withMutationTransaction(async () => {
    const current = ++attempt;
    deferPlanningEffect(async () => { m.events.push(`push ${current}`); });
    return current;
  });
  expect(result).toBe(2);
  expect(m.events).toEqual(["retry", "commit", "push 2"]);
});

it("retains non-admin project membership checks inside the explicit shared session", async () => {
  m.actor.mockResolvedValue({ id: "member", isAdmin: false });
  m.update.mockResolvedValue({ matchedCount: 0 });
  const write = vi.fn();
  await expect(withMutationTransaction(() => withProjectPlanning("p", write))).rejects.toThrow("You don't have access to this project.");
  expect(m.update).toHaveBeenCalledWith({ _id: "p", memberIds: "member" }, { $inc: { planningVersion: 1 } }, { session: { id: "session" } });
  expect(write).not.toHaveBeenCalled();
  expect(m.events).toEqual(["begin", "abort"]);
});

it("isolates sessions and deferred queues across concurrent outer commands", async () => {
  let releaseFirst!: () => void;
  let firstEntered!: () => void;
  const gate = new Promise<void>(resolve => { releaseFirst = resolve; });
  const entered = new Promise<void>(resolve => { firstEntered = resolve; });
  let transactionId = 0;
  m.transaction.mockImplementation(async fn => {
    const id = ++transactionId;
    const result = await fn({ id: `session ${id}` });
    m.events.push(`commit ${id}`);
    return result;
  });
  const first = withMutationTransaction(async () => {
    deferPlanningEffect(async () => { m.events.push("push first"); });
    firstEntered();
    await gate;
    return withProjectPlanning("first", async () => "first result");
  });
  await entered;
  const second = await withMutationTransaction(() => withProjectPlanning("second", async () => {
    deferPlanningEffect(async () => { m.events.push("push second"); });
    return "second result";
  }));
  expect(second).toBe("second result");
  expect(m.events).toEqual(["commit 2", "push second"]);
  releaseFirst();
  expect(await first).toBe("first result");
  expect(m.transaction).toHaveBeenCalledTimes(2);
  expect(m.update).toHaveBeenCalledWith({ _id: "first" }, { $inc: { planningVersion: 1 } }, { session: { id: "session 1" } });
  expect(m.update).toHaveBeenCalledWith({ _id: "second" }, { $inc: { planningVersion: 1 } }, { session: { id: "session 2" } });
  expect(m.events).toEqual(["commit 2", "push second", "commit 1", "push first"]);
});

it.each([
  ["item", withItemPlanning, m.item], ["dependency", withDependencyPlanning, m.dependency], ["log", withTimeLogPlanning, m.log],
  ["correction", withTimeCorrectionPlanning, m.correction], ["issue", withIssuePlanning, m.issue],
] as const)("keeps the %s planning target lookup and one shared project transaction", async (_kind, wrapper, find) => {
  const result = await withMutationTransaction(() => wrapper("target", async () => "saved"));
  expect(result).toBe("saved");
  expect(find).toHaveBeenCalledWith("target", expect.any(Object));
  expect(m.transaction).toHaveBeenCalledTimes(1);
  expect(m.update).toHaveBeenCalledWith({ _id: "p" }, { $inc: { planningVersion: 1 } }, { session: { id: "session" } });
});
