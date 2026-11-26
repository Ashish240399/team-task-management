// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { Types } from "mongoose";
const m = vi.hoisted(() => ({ actor: vi.fn(), admin: vi.fn(), project: vi.fn(), user: vi.fn(), sprint: vi.fn(), create: vi.fn(), load: vi.fn(), audit: vi.fn(), notify: vi.fn(), baseline: vi.fn(), remove: vi.fn(), purge: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/db", () => ({ connectDb: vi.fn() }));
vi.mock("@/server/auth", () => ({ actor: m.actor, adminActor: m.admin, UserError: class extends Error {} }));
vi.mock("@/server/planning-transaction", () => ({ withProjectPlanning: async (_: string, fn: () => Promise<unknown>) => fn(), withItemPlanning: async (_: string, fn: () => Promise<unknown>) => fn() }));
vi.mock("@/server/audit", () => ({ audit: m.audit, activity: vi.fn(), notify: m.notify }));
vi.mock("@/server/baseline", () => ({ saveBaseline: m.baseline }));
vi.mock("@/server/planning", () => ({ getProjection: vi.fn() }));
vi.mock("@/server/deletion", () => ({ deleteWorkItems: m.purge }));
vi.mock("@/server/models", () => ({
  Project: { findById: m.project }, User: { findById: m.user, find: () => ({ lean: async () => [{ _id: "admin" }] }) },
  Sprint: { findById: m.sprint }, Leave: { find: () => ({ lean: async () => [] }) },
  WorkItem: { create: m.create, findById: m.load, find: () => ({ lean: async () => [] }), exists: async () => false, deleteOne: m.remove },
  TimeLog: {}, Dependency: {}, Issue: {}, Submission: {}, Settings: {}, Comment: {},
}));
import * as actions from "./items";
import { UserError } from "@/server/auth";
import { raiseDependency } from "@/server/work";
const devId = new Types.ObjectId(); const projectId = new Types.ObjectId(); const sprintId = new Types.ObjectId();
const dev = { id: String(devId), name: "Developer", roles: ["member"], isAdmin: false, isQa: false };
const dates = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"];
const input = { title: "Build search", description: "Implement PRD search", estimateHours: 4, sprintId: String(sprintId), plannedStartDate: dates[0], plannedFinishDate: dates[1], reason: "Original PRD requirement" };
const lean = <T,>(value: T) => ({ lean: async () => value });
const propose = (value = input) => actions.proposeTaskAction(String(projectId), value);
beforeEach(() => {
  vi.clearAllMocks();
  m.actor.mockResolvedValue(dev); m.admin.mockResolvedValue({ id: new Types.ObjectId().toString(), name: "Admin", roles: ["admin"], isAdmin: true });
  m.project.mockReturnValue(lean({ _id: projectId, status: "active", archived: false, memberIds: [devId] }));
  m.user.mockReturnValue(lean({ roles: ["member"], isActive: true, workDays: [1, 2, 3, 4, 5], capacityHoursPerDay: 8 }));
  m.sprint.mockReturnValue(lean({ _id: sprintId, projectId, workingDates: dates }));
  m.create.mockImplementation(async (data) => ({ ...data, _id: new Types.ObjectId(), id: "proposed" }));
});
it("allows a developer to propose a task without a reason", async () => {
  expect(await actions.proposeTaskAction(String(projectId), { ...input, reason: undefined })).toMatchObject({ ok: true });
  expect(m.create).toHaveBeenCalledWith(expect.objectContaining({ proposalRequest: expect.objectContaining({ reason: "" }) }));
});
it.each([undefined, "", "Split implementation"])("allows the assigned developer to propose a subtask before the sprint starts with reason %s", async (reason) => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-26T06:00:00Z"));
  try {
    const parentId = new Types.ObjectId();
    m.load.mockResolvedValue({ _id: parentId, id: String(parentId), projectId, sprintId, parentId: null, type: "task", assigneeId: devId, isProposed: false, priority: "medium" });
    m.sprint.mockReturnValue(lean({ _id: sprintId, projectId, startDate: dates[0], workingDates: dates }));
    expect(await actions.proposeSubtaskAction(String(parentId), { title: "Documentation", estimateHours: 4, plannedStartDate: dates[0], plannedFinishDate: dates[1], reason })).toMatchObject({ ok: true });
    expect(m.create).toHaveBeenCalledWith(expect.objectContaining({ parentId: String(parentId), sprintId, type: "subtask", assigneeId: dev.id, isProposed: true, reason: reason ?? "" }));
  } finally { vi.useRealTimers(); }
});
it("creates a pending self-assigned task and tells the admins without committing scope", async () => {
  expect(await propose()).toMatchObject({ ok: true });
  expect(m.create).toHaveBeenCalledWith(expect.objectContaining({ projectId: String(projectId), parentId: null, type: "task", isProposed: true, proposedBy: dev.id, assigneeId: dev.id, priority: "medium", qaRequired: true, proposalRequest: expect.objectContaining({ reason: input.reason }) }));
  expect(m.notify).toHaveBeenCalledWith(["admin"], expect.objectContaining({ type: "proposed_task" }));
  expect(m.baseline).not.toHaveBeenCalled();
});
it.each(["qa", "nonmember", "closed", "archived", "foreign sprint"])("refuses proposal from invalid context: %s", async (scenario) => {
  if (scenario === "qa") m.actor.mockResolvedValue({ ...dev, roles: ["qa"], isQa: true });
  if (scenario === "nonmember") m.project.mockReturnValue(lean({ status: "active", memberIds: [] }));
  if (scenario === "closed") m.project.mockReturnValue(lean({ status: "completed", memberIds: [devId] }));
  if (scenario === "archived") m.project.mockReturnValue(lean({ status: "active", archived: true, memberIds: [devId] }));
  if (scenario === "foreign sprint") m.sprint.mockReturnValue(lean({ projectId: new Types.ObjectId(), workingDates: dates }));
  expect(await propose()).toMatchObject({ ok: false }); expect(m.create).not.toHaveBeenCalled();
});
it("rejects injected assignment or approval fields", async () => {
  expect(await propose({ ...input, assigneeId: new Types.ObjectId().toString(), isProposed: false } as typeof input)).toMatchObject({ ok: false });
  expect(m.create).not.toHaveBeenCalled();
});
it("does not let a developer bypass QA through the proposal input", async () => {
  expect(await propose({ ...input, qaRequired: false } as typeof input)).toMatchObject({ ok: false });
  expect(m.create).not.toHaveBeenCalled();
});
function proposal() {
  const id = new Types.ObjectId();
  const item = { ...input, _id: id, id: String(id), projectId, sprintId, type: "task", parentId: null, assigneeId: devId, isProposed: true, proposedBy: devId, proposalRequest: input, save: vi.fn() };
  m.load.mockResolvedValue(item); return item;
}
it("lets the admin edit and approve a parentless task then notifies its developer", async () => {
  const item = proposal();
  expect(await actions.approveProposalAction(item.id, 6, true, undefined, { plannedStartDate: dates[0], plannedFinishDate: dates[2] }, { title: "Search with filters", description: "Approved details" })).toMatchObject({ ok: true });
  expect(item).toMatchObject({ title: "Search with filters", estimateHours: 6, isProposed: false, plannedFinishDate: dates[2] });
  expect(m.notify).toHaveBeenCalledWith([dev.id], expect.objectContaining({ type: "proposal_approved", text: expect.stringMatching(/task/i) }), expect.any(String));
  expect(m.baseline).toHaveBeenCalled();
});
it("does not permit approving a task after its project has closed", async () => {
  const item = proposal(); m.project.mockReturnValue(lean({ status: "completed", memberIds: [devId] }));
  expect(await actions.approveProposalAction(item.id, 4, true, undefined, input)).toMatchObject({ ok: false });
  expect(item.save).not.toHaveBeenCalled();
});
it("rechecks developer eligibility and project membership on approval", async () => {
  const item = proposal(); m.user.mockReturnValue(lean({ roles: ["qa"], isActive: true }));
  expect(await actions.approveProposalAction(item.id, 4, true, undefined, input)).toMatchObject({ ok: false });
  expect(item.save).not.toHaveBeenCalled();
  m.user.mockReturnValue(lean({ roles: ["member"], isActive: true }));
  m.project.mockReturnValue(lean({ status: "active", memberIds: [] }));
  expect(await actions.approveProposalAction(item.id, 4, true, undefined, input)).toMatchObject({ ok: false });
});
it("rejects a task proposal with a reason and notifies its proposer", async () => {
  const item = proposal();
  expect(await actions.approveProposalAction(item.id, 0, false, "Already covered")).toMatchObject({ ok: true });
  expect(m.purge).toHaveBeenCalledWith(item.projectId, [item._id]);
  expect(m.notify).toHaveBeenCalledWith([dev.id], expect.objectContaining({ text: expect.stringContaining("Already covered") }));
});
it("notifies the proposer as well when the admin reassigns before approval", async () => {
  const item = proposal(), assignee = new Types.ObjectId(); item.assigneeId = assignee;
  m.project.mockReturnValue(lean({ status: "active", memberIds: [devId, assignee] }));
  expect(await actions.approveProposalAction(item.id, 4, true, undefined, input)).toMatchObject({ ok: true });
  expect(m.notify).toHaveBeenCalledWith(expect.arrayContaining([dev.id, String(assignee)]), expect.objectContaining({ type: "proposal_approved" }), expect.any(String));
});
it("only permits admins to approve", async () => {
  const item = proposal(); m.admin.mockRejectedValue(new UserError("Admin access required"));
  expect(await actions.approveProposalAction(item.id, 4, true, undefined, input)).toMatchObject({ ok: false });
  expect(item.save).not.toHaveBeenCalled();
});
it("does not allow pending tasks to create dependency work", async () => {
  const item = proposal();
  await expect(raiseDependency(dev as never, item.id, { providerId: new Types.ObjectId().toString(), description: "Need an API", keepWorking: false })).rejects.toThrow(/approval|approved/);
});
it("does not allow pending tasks to receive approved or proposed subtasks", async () => {
  const item = proposal();
  expect(await actions.createItemAction(String(projectId), item.id, { title: "Child", priority: "medium", assigneeId: dev.id, estimateHours: 1, plannedStartDate: dates[0], plannedFinishDate: dates[1] })).toMatchObject({ ok: false, error: expect.stringMatching(/Approve/) });
  expect(await actions.proposeSubtaskAction(item.id, input)).toMatchObject({ ok: false, error: expect.stringMatching(/approved/) });
});
