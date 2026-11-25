// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { Types } from "mongoose";
const m = vi.hoisted(() => ({ calls: [] as { model: string; op: string; args: unknown[] }[], items: [] as Record<string, unknown>[] }));
vi.mock("server-only", () => ({}));
vi.mock("./models", () => Object.fromEntries(["WorkItem", "TimeLog", "Submission", "Issue", "Comment", "Activity", "TimeCorrection", "Dependency", "Notification"].map((name) => [name, {
  find: (...args: unknown[]) => { m.calls.push({ model: name, op: "find", args }); return { lean: async () => name === "WorkItem" ? m.items : [{ _id: "dep" }] }; },
  deleteMany: async (...args: unknown[]) => { m.calls.push({ model: name, op: "deleteMany", args }); return { deletedCount: 1 }; },
  updateMany: async (...args: unknown[]) => { m.calls.push({ model: name, op: "updateMany", args }); },
}])));
import { deleteWorkItems } from "./deletion";
const projectId = new Types.ObjectId();
const taskId = new Types.ObjectId();
const childId = new Types.ObjectId();
beforeEach(() => { m.calls = []; m.items = [{ _id: taskId, projectId, title: "Task" }, { _id: childId, projectId, parentId: taskId, title: "Child" }]; });
it("deletes tasks and children with their logs, QA issues, submissions and discussion", async () => {
  const removed = await deleteWorkItems(projectId, [taskId]);
  expect(removed).toEqual(m.items);
  const ids = { $in: [taskId, childId] };
  expect(m.calls.find((c) => c.model === "WorkItem" && c.op === "find")?.args).toEqual([{ projectId, $or: [{ _id: { $in: [taskId] } }, { parentId: { $in: [taskId] } }] }]);
  for (const model of ["TimeLog", "Submission", "Issue", "Comment", "Activity", "TimeCorrection"]) {
    expect(m.calls).toContainEqual({ model, op: "deleteMany", args: [{ workItemId: ids }] });
  }
  expect(m.calls).toContainEqual({ model: "WorkItem", op: "deleteMany", args: [{ projectId, _id: ids }] });
});
it("clears deleted blockers and dependency links on surviving project work", async () => {
  await deleteWorkItems(projectId, [taskId]);
  expect(m.calls).toContainEqual({ model: "WorkItem", op: "updateMany", args: [{ projectId, blockedByItemIds: { $in: [taskId, childId] } }, { $pull: { blockedByItemIds: { $in: [taskId, childId] } } }] });
  expect(m.calls).toContainEqual({ model: "Dependency", op: "updateMany", args: [{ projectId, providerItemId: { $in: [taskId, childId] } }, { $set: { providerItemId: null } }] });
  expect(m.calls).toContainEqual({ model: "WorkItem", op: "updateMany", args: [{ projectId, fromDependencyId: { $in: ["dep"] } }, { $set: { fromDependencyId: null } }] });
});
it("does not mutate other work when there are no matching items", async () => {
  m.items = [];
  expect(await deleteWorkItems(projectId, [])).toEqual([]);
  expect(m.calls.filter((c) => c.op !== "find")).toEqual([]);
});
