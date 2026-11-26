// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { Types } from "mongoose";
const m = vi.hoisted(() => ({ load: vi.fn(), find: vi.fn(), create: vi.fn(), logged: vi.fn(), bulk: vi.fn(), updateMany: vi.fn(), sprint: vi.fn(), leaves: vi.fn(), audit: vi.fn(), status: "planning", docs: [] as Record<string, unknown>[] }));
vi.mock("server-only", () => ({}));
vi.mock("@/server/planning-transaction", () => ({ withProjectPlanning: async (_: string, fn: () => Promise<unknown>) => fn(), withItemPlanning: async (_: string, fn: () => Promise<unknown>) => fn(), withDependencyPlanning: async (_: string, fn: () => Promise<unknown>) => fn() }));

vi.mock("mongoose", async (original) => ({ ...await original<typeof import("mongoose")>(), startSession: async () => ({ withTransaction: async (fn: () => Promise<unknown>) => fn(), endSession: async () => {} }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/db", () => ({ connectDb: vi.fn() }));
vi.mock("@/server/auth", () => ({ adminActor: async () => ({ id: "64b000000000000000000001", name: "Admin" }), UserError: class extends Error {} }));
vi.mock("@/server/action", () => ({ run: async (fn: () => Promise<unknown>) => { try { return { ok: true, data: await fn() }; } catch (e) { return { ok: false, error: (e as Error).message }; } } }));
vi.mock("@/server/audit", () => ({ audit: m.audit, activity: vi.fn(), notify: vi.fn() }));
vi.mock("@/server/work", () => ({ loadItem: m.load, recomputeParent: vi.fn() }));
const projectId = new Types.ObjectId();
const dev = new Types.ObjectId();
const first = new Types.ObjectId();
const second = new Types.ObjectId();
const oldDates = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"];
const nextDates = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25"];
vi.mock("@/server/models", () => ({
  WorkItem: { find: m.find, exists: async (filter: { isProposed?: boolean }) => m.docs.some((d) => filter.isProposed === undefined || d.isProposed === filter.isProposed), create: m.create, bulkWrite: m.bulk, updateMany: m.updateMany, deleteOne: async () => {} },
  Project: { findById: () => ({ lean: async () => ({ status: m.status, memberIds: [dev] }) }) },
  Sprint: { findById: m.sprint },
  User: { findById: () => ({ lean: async () => ({ name: "Alex Developer", isActive: true, roles: ["member"], workDays: [1, 2, 3, 4, 5], capacityHoursPerDay: 8 }) }) },
  Leave: { find: m.leaves },
  TimeLog: { exists: m.logged }, Comment: {}, Dependency: {},
}));
import { approveProposalAction, createItemAction, updateItemAction } from "./items";
beforeEach(() => {
  vi.clearAllMocks(); m.docs = []; m.status = "planning";
  m.logged.mockResolvedValue(false);
  m.leaves.mockReturnValue({ lean: async () => [] });
  m.find.mockImplementation(() => ({ lean: async () => m.docs }));
  m.sprint.mockImplementation((id) => ({ lean: async () => ({ _id: id, projectId, workingDates: String(id) === String(first) ? oldDates : nextDates }) }));
  m.create.mockImplementation(async (data) => { const doc = { ...data, _id: new Types.ObjectId(), id: String(m.docs.length + 1) }; m.docs.push(doc); return doc; });
  m.bulk.mockImplementation(async (operations) => { for (const op of operations) { const child = m.docs.find((d) => String(d._id) === String(op.updateOne.filter._id)); if (child) Object.assign(child, op.updateOne.update.$set); } });
});
const input = { title: "Account setup", description: "", priority: "medium" as const, assigneeId: String(dev), estimateHours: 8, qaRequired: true };
it("creates an unassigned task and preserves unassigned scope when splitting it", async () => {
  const schedule = { sprintId: String(first), plannedStartDate: oldDates[0], plannedFinishDate: oldDates[1] };
  expect(await createItemAction(String(projectId), null, { ...input, ...schedule, assigneeId: "" })).toMatchObject({ ok: true });
  expect(m.docs[0].assigneeId).toBeNull();
  const parent = { ...m.docs[0], _id: new Types.ObjectId(), projectId, sprintId: first, parentId: null, title: input.title, estimateHours: 8, assigneeId: null };
  m.docs = []; m.load.mockResolvedValue(parent);
  expect(await createItemAction(String(projectId), String(parent._id), { ...input, ...schedule, assigneeId: null, estimateHours: 3 })).toMatchObject({ ok: true, data: { remainderHours: 5 } });
  expect(m.docs).toHaveLength(2);
  expect(m.docs.every(doc => doc.assigneeId === null)).toBe(true);
});
it("adds original PRD work directly to an active project's sprint", async () => {
  m.status = "active";
  expect(await createItemAction(String(projectId), null, { ...input, sprintId: String(first), plannedStartDate: oldDates[0], plannedFinishDate: oldDates[1] })).toMatchObject({ ok: true });
  expect(m.create).toHaveBeenCalledWith(expect.objectContaining({ origin: "original" }));
});
it("can replan an active parent emptied by deleting its last approved subtask", async () => {
  m.status = "active";
  const parent = { ...input, _id: new Types.ObjectId(), id: "parent", projectId, sprintId: first, parentId: null, type: "task", estimateHours: 0, plannedStartDate: null, plannedFinishDate: null, save: vi.fn(), createdAt: new Date() };
  m.load.mockResolvedValue(parent);
  expect(await updateItemAction(String(parent._id), { ...input, estimateHours: 4, sprintId: String(first), plannedStartDate: oldDates[0], plannedFinishDate: oldDates[1] })).toMatchObject({ ok: true });
  expect(parent).toMatchObject({ estimateHours: 4, plannedStartDate: oldDates[0], plannedFinishDate: oldDates[1] });
  expect(parent.save).toHaveBeenCalled();
});
it("preserves remaining scope in the same sprint when a task is first split", async () => {
  const parent = { _id: new Types.ObjectId(), projectId, sprintId: first, estimateHours: 8, title: "Account setup", assigneeId: dev, plannedStartDate: oldDates[0], plannedFinishDate: oldDates[5] };
  m.load.mockResolvedValue(parent);
  const result = await createItemAction(String(projectId), String(parent._id), { ...input, estimateHours: 3, plannedStartDate: oldDates[0], plannedFinishDate: oldDates[1] });
  expect(result).toMatchObject({ ok: true, data: { remainderHours: 5 } });
  expect(m.docs.map((d) => ({ sprintId: String(d.sprintId), hours: d.estimateHours }))).toEqual([{ sprintId: String(first), hours: 3 }, { sprintId: String(first), hours: 5 }]);
});
it("moves a task and child schedules together after an explicit reschedule choice", async () => {
  const parent = { ...input, _id: new Types.ObjectId(), id: "parent", projectId, sprintId: first, parentId: null, save: vi.fn(), createdAt: new Date() };
  m.load.mockResolvedValue(parent);
  const child = { _id: new Types.ObjectId(), parentId: parent._id, projectId, sprintId: first, assigneeId: dev, estimateHours: 8, isProposed: false, plannedStartDate: oldDates[0], plannedFinishDate: oldDates[1] };
  m.docs = [child];
  const result = await updateItemAction(String(parent._id), { ...input, sprintId: String(second), rescheduleSubtasks: true });
  expect(result).toMatchObject({ ok: true });
  expect(String(parent.sprintId)).toBe(String(second));
  expect(child).toMatchObject({ sprintId: String(second), plannedStartDate: "2026-12-14", plannedFinishDate: "2026-12-15" });
});
it("explains which child cannot fit in a shorter target Development window", async () => {
  const parent = { ...input, _id: new Types.ObjectId(), id: "parent", projectId, sprintId: first, parentId: null, save: vi.fn(), createdAt: new Date() };
  m.load.mockResolvedValue(parent);
  m.docs = [{ _id: new Types.ObjectId(), title: "Login endpoint", parentId: parent._id, projectId, sprintId: first, assigneeId: dev, estimateHours: 8, isProposed: false, plannedStartDate: oldDates[0], plannedFinishDate: oldDates[5] }];
  m.sprint.mockImplementation(id => ({ lean: async () => String(id) === String(first) ? { _id: id, projectId, workingDates: oldDates } : { _id: id, projectId, workingDates: nextDates.slice(0, 5), durationDays: 5, developmentDays: 4, qaDays: 1, deploymentDays: 0 } }));
  expect(await updateItemAction(String(parent._id), { ...input, sprintId: String(second), rescheduleSubtasks: true })).toMatchObject({ ok: false, error: expect.stringMatching(/Login endpoint.*Alex Developer.*development/i) });
  expect(parent.save).not.toHaveBeenCalled();
  expect(m.bulk).not.toHaveBeenCalled();
});
it("edits split task metadata without revalidating approved child dates against new leave", async () => {
  const parent = { ...input, _id: new Types.ObjectId(), id: "parent", projectId, sprintId: first, parentId: null, save: vi.fn(), createdAt: new Date() };
  m.load.mockResolvedValue(parent);
  const child = { _id: new Types.ObjectId(), title: "Login endpoint", parentId: parent._id, projectId, sprintId: first, assigneeId: dev, estimateHours: 8, isProposed: false, plannedStartDate: oldDates[0], plannedFinishDate: oldDates[1] };
  m.docs = [child, { isProposed: true, estimateHours: 99, plannedStartDate: oldDates[5], plannedFinishDate: oldDates[5] }];
  m.leaves.mockReturnValue({ lean: async () => [{ from: oldDates[0], to: oldDates[5] }] });
  const result = await updateItemAction(String(parent._id), { ...input, title: "Updated account setup", priority: "high", qaRequired: false, sprintId: String(first) });
  expect(result).toMatchObject({ ok: true });
  expect(parent).toMatchObject({ title: "Updated account setup", priority: "high", qaRequired: false, estimateHours: 8, plannedStartDate: "2026-11-30", plannedFinishDate: "2026-12-01" });
  expect(child).toMatchObject({ sprintId: first, plannedStartDate: "2026-11-30", plannedFinishDate: "2026-12-01" });
  expect(m.bulk).not.toHaveBeenCalled();
});
it("names the child and assignee when moving a split task fails capacity validation", async () => {
  const parent = { ...input, _id: new Types.ObjectId(), id: "parent", projectId, sprintId: first, parentId: null, save: vi.fn(), createdAt: new Date() };
  m.load.mockResolvedValue(parent);
  m.docs = [{ _id: new Types.ObjectId(), title: "Login endpoint", parentId: parent._id, projectId, sprintId: first, assigneeId: dev, estimateHours: 8, isProposed: false, plannedStartDate: oldDates[0], plannedFinishDate: oldDates[1] }];
  m.leaves.mockReturnValue({ lean: async () => [{ from: nextDates[0], to: nextDates[5] }] });
  const result = await updateItemAction(String(parent._id), { ...input, sprintId: String(second), rescheduleSubtasks: true });
  expect(result).toMatchObject({ ok: false, error: expect.stringMatching(/Login endpoint.*Alex Developer.*capacity/i) });
  expect(parent.save).not.toHaveBeenCalled();
  expect(m.bulk).not.toHaveBeenCalled();
});
it("names the child and assignee when its original development dates prevent a move", async () => {
  const parent = { ...input, _id: new Types.ObjectId(), id: "parent", projectId, sprintId: first, parentId: null, save: vi.fn(), createdAt: new Date() };
  m.load.mockResolvedValue(parent);
  m.docs = [{ _id: new Types.ObjectId(), title: "Legacy endpoint", parentId: parent._id, projectId, sprintId: first, assigneeId: dev, estimateHours: 8, isProposed: false, plannedStartDate: null, plannedFinishDate: null }];
  expect(await updateItemAction(String(parent._id), { ...input, sprintId: String(second), rescheduleSubtasks: true })).toMatchObject({ ok: false, error: expect.stringMatching(/Legacy endpoint.*Alex Developer.*development/i) });
  expect(parent.save).not.toHaveBeenCalled();
  expect(m.bulk).not.toHaveBeenCalled();
});
it("preserves the parent's remaining scope when approving its first proposed subtask", async () => {
  const parent = { _id: new Types.ObjectId(), projectId, sprintId: first, estimateHours: 8, title: "Accounts", assigneeId: dev, priority: "medium", plannedStartDate: oldDates[0], plannedFinishDate: oldDates[5], save: vi.fn() };
  const proposal = { _id: new Types.ObjectId(), id: "proposal", projectId, sprintId: first, parentId: parent._id, assigneeId: dev, isProposed: true, save: vi.fn() };
  m.docs = [proposal];
  m.load.mockImplementation(async (id) => String(id) === String(parent._id) ? parent : proposal);
  expect(await approveProposalAction(String(proposal._id), 3, true, undefined, { plannedStartDate: oldDates[0], plannedFinishDate: oldDates[1] })).toMatchObject({ ok: true });
  expect(m.docs.filter((d) => d !== proposal)).toEqual([expect.objectContaining({ sprintId: String(first), estimateHours: 5 })]);
});
it("does not approve a first split after time has already been logged on the parent", async () => {
  const parent = { _id: new Types.ObjectId(), projectId, sprintId: first, estimateHours: 8, title: "Accounts", assigneeId: dev };
  const proposal = { _id: new Types.ObjectId(), id: "proposal", projectId, sprintId: first, parentId: parent._id, assigneeId: dev, isProposed: true, save: vi.fn() };
  m.docs = [proposal]; m.logged.mockResolvedValue(true);
  m.load.mockImplementation(async (id) => String(id) === String(parent._id) ? parent : proposal);
  expect(await approveProposalAction(String(proposal._id), 3, true, undefined, { plannedStartDate: oldDates[0], plannedFinishDate: oldDates[1] })).toMatchObject({ ok: false, error: expect.stringMatching(/logged/) });
  expect(proposal.save).not.toHaveBeenCalled();
});

it("requires explicit scope approval when a proposed subtask grows the parent budget", async () => {
  const parent = { _id: new Types.ObjectId(), projectId, sprintId: first, estimateHours: 8, title: "Accounts", assigneeId: dev, plannedStartDate: oldDates[0], plannedFinishDate: oldDates[5] };
  const proposal = { _id: new Types.ObjectId(), id: "proposal", projectId, sprintId: first, parentId: parent._id, assigneeId: dev, isProposed: true, save: vi.fn() };
  m.docs = [proposal];
  m.load.mockImplementation(async (id) => String(id) === String(parent._id) ? parent : proposal);
  expect(await approveProposalAction(String(proposal._id), 12, true, undefined, { plannedStartDate: oldDates[0], plannedFinishDate: oldDates[5] })).toMatchObject({ ok: false, error: expect.stringMatching(/scope|increase/i) });
  expect(proposal.isProposed).toBe(true);
  expect(proposal.save).not.toHaveBeenCalled();
});

it("keeps a legacy proposal's full description and authorship when rejecting it", async () => {
  const createdAt = new Date("2026-11-20");
  const proposal = { _id: new Types.ObjectId(), id: "legacy", title: "Validation", description: "Original extra work details", projectId, sprintId: first, parentId: new Types.ObjectId(), proposedBy: dev, createdAt, estimateHours: 0, isProposed: true };
  m.load.mockResolvedValue(proposal);
  expect(await approveProposalAction(String(proposal._id), 0, false, "Already covered")).toMatchObject({ ok: true });
  expect(m.audit).toHaveBeenCalledWith(expect.anything(), "workItem", "legacy", "reject_proposal", expect.objectContaining({ request: expect.objectContaining({ title: "Validation", description: "Original extra work details" }), proposedBy: dev, createdAt }), expect.objectContaining({ reason: "Already covered" }));
});
