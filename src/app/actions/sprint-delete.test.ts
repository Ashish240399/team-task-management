// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { Types } from "mongoose";

const m = vi.hoisted(() => ({
  admin: vi.fn(), audit: vi.fn(), refresh: vi.fn(), transaction: vi.fn(), findSprint: vi.fn(), findWork: vi.fn(), purge: vi.fn(), remove: vi.fn(),
  inTransaction: false, sprints: [] as { _id: string; projectId: string; name: string }[],
  items: [] as { _id: string; sprintId: string; isProposed: boolean }[],
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: m.refresh }));
vi.mock("@/server/db", () => ({ connectDb: vi.fn() }));
vi.mock("@/server/auth", () => ({ adminActor: m.admin, UserError: class extends Error {} }));
vi.mock("@/server/audit", () => ({ audit: m.audit }));
vi.mock("@/server/work", () => ({ getSettings: vi.fn() }));
vi.mock("@/server/planning-transaction", () => ({ withProjectPlanning: m.transaction }));
vi.mock("@/server/deletion", () => ({ deleteWorkItems: m.purge }));
vi.mock("@/server/models", () => ({ Sprint: { findById: m.findSprint, deleteOne: m.remove }, WorkItem: { find: m.findWork } }));

import * as actions from "./sprints";
import { UserError } from "@/server/auth";
const projectId = new Types.ObjectId().toString();
const sprintId = new Types.ObjectId().toString();
const foreignProjectId = new Types.ObjectId().toString();
const deleteSprint = async (project = projectId, sprint = sprintId) => {
  expect(actions.deleteSprintAction).toBeTypeOf("function");
  return actions.deleteSprintAction(project, sprint);
};

beforeEach(() => {
  vi.clearAllMocks();
  m.inTransaction = false;
  m.sprints = [{ _id: sprintId, projectId, name: "Sprint 1" }];
  m.items = [];
  m.transaction.mockImplementation(async (_: string, operation: () => Promise<unknown>) => {
    m.inTransaction = true;
    try { return await operation(); } finally { m.inTransaction = false; }
  });
  m.admin.mockImplementation(async () => {
    expect(m.inTransaction).toBe(true);
    return { id: "admin" };
  });
  m.findSprint.mockImplementation((id) => ({ lean: async () => m.sprints.find((s) => s._id === String(id)) ?? null }));
  m.findWork.mockImplementation(() => ({ lean: async () => m.items }));
  m.purge.mockImplementation(async () => { expect(m.inTransaction).toBe(true); return [...m.items]; });
  m.remove.mockImplementation(async (filter) => {
    expect(m.inTransaction).toBe(true);
    const before = m.sprints.length;
    m.sprints = m.sprints.filter((s) => s._id !== String(filter._id) || s.projectId !== String(filter.projectId));
    return { deletedCount: before - m.sprints.length };
  });
});

it("deletes an empty project sprint inside planning transaction and records its audit", async () => {
  expect(await deleteSprint()).toMatchObject({ ok: true });
  expect(m.sprints).toEqual([]);
  expect(m.transaction).toHaveBeenCalledWith(projectId, expect.any(Function));
  expect(m.audit).toHaveBeenCalledWith("admin", "sprint", sprintId, "delete", expect.objectContaining({ name: "Sprint 1", projectId }), null);
  expect(m.refresh).toHaveBeenCalledWith("/", "layout");
});

it("requires an admin before deleting or reading sprint work", async () => {
  m.admin.mockRejectedValue(new UserError("Only the admin can do that."));
  expect(await deleteSprint()).toMatchObject({ ok: false, error: expect.stringMatching(/admin/) });
  expect(m.sprints).toHaveLength(1);
  expect(m.findWork).not.toHaveBeenCalled();
  expect(m.audit).not.toHaveBeenCalled();
});

it.each([false, true])("deletes a populated sprint including its work (isProposed=%s)", async (isProposed) => {
  m.items = [{ _id: "task", sprintId, isProposed }];
  expect(await deleteSprint()).toMatchObject({ ok: true });
  expect(m.sprints).toHaveLength(0);
  expect(m.findWork).toHaveBeenCalledWith({ projectId, sprintId }, { _id: 1 });
  expect(m.purge).toHaveBeenCalledWith(projectId, ["task"]);
  expect(m.audit).toHaveBeenCalledWith("admin", "sprint", sprintId, "delete", expect.objectContaining({ items: m.items }), null);
  expect(m.refresh).toHaveBeenCalled();
});

it.each(["missing", "foreign", "invalid sprint", "invalid project"])("rejects a %s sprint without deleting anything", async (scenario) => {
  if (scenario === "missing") m.sprints = [];
  if (scenario === "foreign") m.sprints[0].projectId = foreignProjectId;
  expect(await deleteSprint(scenario === "invalid project" ? "bad-project" : projectId, scenario === "invalid sprint" ? "bad-sprint" : sprintId)).toMatchObject({ ok: false, error: expect.stringMatching(/project|sprint/i) });
  expect(m.remove).not.toHaveBeenCalled();
  expect(m.audit).not.toHaveBeenCalled();
});
