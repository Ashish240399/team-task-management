// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { Types } from "mongoose";
const m = vi.hoisted(() => ({ defer: vi.fn(), purgeFailures: vi.fn(), admin: vi.fn(), transaction: vi.fn(), purge: vi.fn(), audit: vi.fn(), refresh: vi.fn(), remove: vi.fn(), cleanup: vi.fn(), recompute: vi.fn(), update: vi.fn(), load: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: m.refresh }));
vi.mock("@/server/db", () => ({ connectDb: vi.fn() }));
vi.mock("@/server/auth", () => ({ adminActor: m.admin, UserError: class extends Error {} }));
vi.mock("@/server/planning-transaction", () => ({ withProjectPlanning: m.transaction, withItemPlanning: m.transaction, deferPlanningEffect: m.defer }));
vi.mock("@/server/api-failures/store", () => ({ purgeProjectApiFailures: m.purgeFailures }));
vi.mock("@/server/deletion", () => ({ deleteWorkItems: m.purge }));
vi.mock("@/server/audit", () => ({ audit: m.audit }));
vi.mock("@/server/baseline", () => ({ saveBaseline: vi.fn() }));
vi.mock("@/server/planning", () => ({ getProjection: vi.fn() }));
vi.mock("@/server/work", () => ({ loadItem: m.load, recomputeParent: m.recompute }));
vi.mock("@/server/models", () => ({
  Project: { findById: () => ({ lean: async () => ({ name: "Project", status: "active" }) }), deleteOne: m.remove },
  WorkItem: { find: () => ({ lean: async () => [{ _id: "task" }] }), exists: async () => false, updateOne: m.update }, User: {},
  ...Object.fromEntries(["Baseline", "ChangeRequest", "Dependency", "Issue", "Notification", "Sprint", "Submission", "TimeLog"].map((name) => [name, { deleteMany: (...args: unknown[]) => m.cleanup(name, ...args) }])),
}));
import { UserError } from "@/server/auth";
import { deleteProjectAction } from "./projects";
import { deleteItemAction } from "./items";
const projectId = new Types.ObjectId().toString();
beforeEach(() => {
  vi.clearAllMocks();
  m.defer.mockReturnValue(true); // inside withProjectPlanning the real deferPlanningEffect always queues
  m.admin.mockResolvedValue({ id: "admin" });
  m.transaction.mockImplementation(async (_: string, operation: () => Promise<unknown>) => operation());
  m.purge.mockResolvedValue([{ _id: "task", title: "Logged task" }]);
  m.load.mockResolvedValue({ _id: "task", id: "task", projectId: "project", parentId: "parent", title: "Logged task", isProposed: false });
});
it("deletes an active project and all project data under its planning transaction", async () => {
  expect(await deleteProjectAction(projectId)).toMatchObject({ ok: true });
  expect(m.transaction).toHaveBeenCalledWith(projectId, expect.any(Function));
  expect(m.purge).toHaveBeenCalledWith(projectId, ["task"]);
  for (const name of ["Baseline", "ChangeRequest", "Sprint", "Submission", "Issue", "TimeLog", "Dependency"]) expect(m.cleanup).toHaveBeenCalledWith(name, { projectId });
  expect(m.remove).toHaveBeenCalledWith({ _id: projectId });
  expect(m.audit).toHaveBeenCalledWith("admin", "project", projectId, "delete", expect.objectContaining({ name: "Project", items: expect.any(Array) }), null);
});
it("allows logged subtasks to be deleted and resets a parent whose last child was removed", async () => {
  expect(await deleteItemAction("task")).toMatchObject({ ok: true });
  expect(m.purge).toHaveBeenCalledWith("project", ["task"]);
  expect(m.recompute).toHaveBeenCalledWith("parent");
  expect(m.update).toHaveBeenCalledWith({ _id: "parent", projectId: "project" }, { $set: { estimateHours: 0, status: "todo", plannedStartDate: null, plannedFinishDate: null, completedAt: null } });
});
it("preserves an executable parent when deleting its only proposed subtask", async () => {
  m.load.mockResolvedValue({ _id: "proposal", id: "proposal", projectId: "project", parentId: "parent", title: "Proposed work", isProposed: true });
  expect(await deleteItemAction("proposal")).toMatchObject({ ok: true });
  expect(m.update).not.toHaveBeenCalled();
});
it.each(["project", "task"])("requires admin authorization before deleting a %s", async (kind) => {
  m.admin.mockRejectedValue(new UserError("Only the admin can do that."));
  expect(await (kind === "project" ? deleteProjectAction(projectId) : deleteItemAction("task"))).toMatchObject({ ok: false, error: expect.stringMatching(/admin/) });
  expect(m.purge).not.toHaveBeenCalled(); expect(m.remove).not.toHaveBeenCalled(); expect(m.audit).not.toHaveBeenCalled();
});
it("does not publish success or audit when transactional cleanup fails", async () => {
  m.purge.mockRejectedValue(new UserError("Cleanup failed. Retry."));
  expect(await deleteProjectAction(projectId)).toMatchObject({ ok: false, error: expect.stringMatching(/Retry/) });
  expect(m.remove).not.toHaveBeenCalled(); expect(m.audit).not.toHaveBeenCalled(); expect(m.refresh).not.toHaveBeenCalled();
});
it("purges the project's API failures only after the deletion transaction commits", async () => {
  const committed: string[] = [];
  m.transaction.mockImplementation(async (_: string, operation: () => Promise<unknown>) => { const value = await operation(); committed.push("commit"); return value; });
  m.defer.mockImplementation(() => true);
  m.purgeFailures.mockImplementation(async () => { committed.push("purge"); });
  expect(await deleteProjectAction(projectId)).toMatchObject({ ok: true });
  expect(m.defer).toHaveBeenCalledOnce();
  expect(m.purgeFailures).not.toHaveBeenCalled();
  await m.defer.mock.calls[0][0]();
  expect(m.purgeFailures).toHaveBeenCalledWith(projectId);
  expect(committed).toEqual(["commit", "purge"]);
});
it("queues no API failure purge when the project deletion fails", async () => {
  m.purge.mockRejectedValue(new UserError("Cleanup failed. Retry."));
  await deleteProjectAction(projectId);
  expect(m.defer).not.toHaveBeenCalled();
});
it("refuses to finish a deletion whose API failure purge could not be scheduled after commit", async () => {
  m.defer.mockImplementation(() => false);
  expect(await deleteProjectAction(projectId)).toMatchObject({ ok: false });
  expect(m.purgeFailures).not.toHaveBeenCalled();
});
