import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const actions = vi.hoisted(() => Object.fromEntries([
  "createProjectAction", "updateProjectAction", "changeProjectDateAction", "deleteProjectAction",
  "sprintChoicesAction", "saveSprintAction", "deleteSprintAction",
  "createItemAction", "updateItemAction", "proposeTaskAction", "proposeSubtaskAction", "approveProposalAction",
  "addCommentAction", "editCommentAction", "deleteCommentAction", "deleteItemAction",
  "previewChangeRequestAction", "applyChangeRequestAction", "reorderQueueAction", "setBlockedByAction",
].map(id => [id, vi.fn()])));
vi.mock("@/app/actions/projects", () => ({ createProjectAction: actions.createProjectAction, updateProjectAction: actions.updateProjectAction, changeProjectDateAction: actions.changeProjectDateAction, deleteProjectAction: actions.deleteProjectAction }));
vi.mock("@/app/actions/sprints", () => ({ sprintChoicesAction: actions.sprintChoicesAction, saveSprintAction: actions.saveSprintAction, deleteSprintAction: actions.deleteSprintAction }));
vi.mock("@/app/actions/items", () => ({ createItemAction: actions.createItemAction, updateItemAction: actions.updateItemAction, proposeTaskAction: actions.proposeTaskAction, proposeSubtaskAction: actions.proposeSubtaskAction, approveProposalAction: actions.approveProposalAction, addCommentAction: actions.addCommentAction, editCommentAction: actions.editCommentAction, deleteCommentAction: actions.deleteCommentAction, deleteItemAction: actions.deleteItemAction }));
vi.mock("@/app/actions/planning", () => ({ previewChangeRequestAction: actions.previewChangeRequestAction, applyChangeRequestAction: actions.applyChangeRequestAction, reorderQueueAction: actions.reorderQueueAction, setBlockedByAction: actions.setBlockedByAction }));

import { projectOperations } from "./operations-projects";
import { operationInputSchema } from "./operation-input";

const projectId = "aaaaaaaaaaaaaaaaaaaaaaaa", itemId = "bbbbbbbbbbbbbbbbbbbbbbbb", userId = "cccccccccccccccccccccccc", sprintId = "dddddddddddddddddddddddd";
const item = { title: "Ship", priority: "high", assigneeId: userId, estimateHours: 1.25, sprintId, plannedStartDate: "2026-11-24", plannedFinishDate: "2026-11-25" };
const parsedItem = { title: "Ship", description: "", priority: "high", assigneeId: userId, estimateHours: 1.25, qaRequired: true, rescheduleSubtasks: false, sprintId, plannedStartDate: "2026-11-24", plannedFinishDate: "2026-11-25" };
const change = { kind: "reestimate", itemId, estimateHours: 2.25 };
const request = { title: "Increase", reason: "New scope", origin: "late_stakeholder", requestedBy: "Client", requestedAt: "2026-01-01", changes: [change] };
function operation(id: string) {
  const found = projectOperations.find(operation => operation.id === id);
  expect(found, `${id} must be executable`).toBeDefined();
  return found!;
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.values(actions).forEach(action => action.mockResolvedValue({ ok: true, data: { id: itemId } }));
});

describe("project action adapters", () => {
  it.each([
    { id: "createProjectAction", input: { name: " Launch ", code: "app", priority: "high", startDate: "2026-11-24", deadline: "2026-12-24" }, args: [{ name: "Launch", code: "APP", priority: "high", startDate: "2026-11-24", deadline: "2026-12-24", description: "", status: "planning", memberIds: [] }] },
    { id: "updateProjectAction", input: { projectId, name: "Launch", priority: "high", status: "active", memberIds: [userId] }, args: [projectId, { name: "Launch", description: "", priority: "high", status: "active", memberIds: [userId] }] },
    { id: "changeProjectDateAction", input: { projectId, field: "deadline", to: "2026-12-25", reason: " Client request " }, args: [projectId, { field: "deadline", to: "2026-12-25", reason: "Client request" }] },
    { id: "deleteProjectAction", input: { projectId }, args: [projectId] },
    { id: "sprintChoicesAction", input: { projectId }, args: [projectId] },
    { id: "saveSprintAction", input: { projectId, sprintId, name: " Delivery ", startDate: "2026-11-24", rescheduleWork: true }, args: [projectId, { name: "Delivery", startDate: "2026-11-24", rescheduleWork: true }, sprintId] },
    { id: "saveSprintAction", input: { projectId, name: "Delivery", startDate: "2026-11-24" }, args: [projectId, { name: "Delivery", startDate: "2026-11-24", rescheduleWork: false }, undefined] },
    { id: "deleteSprintAction", input: { projectId, sprintId }, args: [projectId, sprintId] },
    { id: "createItemAction", input: { projectId, parentId: itemId, ...item, rescheduleSubtasks: true }, args: [projectId, itemId, { ...parsedItem, rescheduleSubtasks: true }] },
    { id: "createItemAction", input: { projectId, ...item }, args: [projectId, null, parsedItem] },
    { id: "updateItemAction", input: { itemId, ...item, qaRequired: false, rescheduleSubtasks: true, origin: "original", requestedBy: "Owner", requestedAt: "2026-01-01" }, args: [itemId, { ...parsedItem, qaRequired: false, rescheduleSubtasks: true, origin: "original", requestedBy: "Owner", requestedAt: "2026-01-01" }] },
    { id: "proposeSubtaskAction", input: { parentId: itemId, title: " Child ", estimateHours: "0.25", plannedStartDate: "2026-11-24", plannedFinishDate: "2026-11-25", reason: " Split scope " }, args: [itemId, { title: "Child", description: "", estimateHours: 0.25, plannedStartDate: "2026-11-24", plannedFinishDate: "2026-11-25", reason: "Split scope" }] },
    { id: "approveProposalAction", input: { itemId, estimateHours: "2.25", approve: true, note: "Accepted", range: { plannedStartDate: "2026-11-24", plannedFinishDate: "2026-11-25" }, decision: { title: " Child ", description: " Details ", scopeConfirmed: true, scopeReason: "Extra scope", impactKey: "snapshot" } }, args: [itemId, 2.25, true, "Accepted", { plannedStartDate: "2026-11-24", plannedFinishDate: "2026-11-25" }, { title: "Child", description: "Details", scopeConfirmed: true, scopeReason: "Extra scope", impactKey: "snapshot" }] },
    { id: "approveProposalAction", input: { itemId, estimateHours: 1, approve: false, note: " Out of scope " }, args: [itemId, 1, false, "Out of scope", undefined, undefined] },
    { id: "addCommentAction", input: { itemId, body: " Review @owner " }, args: [itemId, "Review @owner"] },
    { id: "editCommentAction", input: { commentId: itemId, body: " Revised " }, args: [itemId, "Revised"] },
    { id: "deleteCommentAction", input: { commentId: itemId }, args: [itemId] },
    { id: "deleteItemAction", input: { itemId }, args: [itemId] },
    { id: "previewChangeRequestAction", input: { projectId, changes: [change] }, args: [projectId, [{ kind: "reestimate", itemId, estimateHours: 2.25 }]] },
    { id: "applyChangeRequestAction", input: { projectId, ...request }, args: [projectId, { title: "Increase", reason: "New scope", origin: "late_stakeholder", requestedBy: "Client", requestedAt: "2026-01-01", changes: [{ kind: "reestimate", itemId, estimateHours: 2.25 }] }] },
    { id: "reorderQueueAction", input: { orderedItemIds: [itemId, userId] }, args: [[itemId, userId]] },
    { id: "setBlockedByAction", input: { itemId, blockerIds: [userId] }, args: [itemId, [userId]] },
  ])("$id translates validated flat input to original action arguments", async ({ id, input, args }) => {
    const result = await operation(id).execute!(input);
    expect(actions[id]).toHaveBeenCalledExactlyOnceWith(...args);
    expect(result).toEqual({ ok: true, data: { id: itemId } });
  });

  it("collects every required project field before execution", async () => {
    const adapter = operation("createProjectAction");
    const result = adapter.schema.safeParse({ name: "Launch" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues.map(issue => issue.path[0])).toEqual(expect.arrayContaining(["code", "priority", "startDate", "deadline"]));
    await expect(adapter.execute!({ name: "Launch" })).rejects.toThrow();
    expect(actions.createProjectAction).not.toHaveBeenCalled();
  });

  it("rejects a proposal with only the selected proposal and a reason", async () => {
    await operation("approveProposalAction").execute!({ itemId, approve: false, note: "Out of scope" });
    expect(actions.approveProposalAction).toHaveBeenCalledExactlyOnceWith(itemId, 0, false, "Out of scope", undefined, undefined);
  });

  it("collects sprint and development dates before creating a root task", async () => {
    const input = { projectId, title: "Ship", priority: "high", assigneeId: userId, estimateHours: 1 };
    const adapter = operation("createItemAction");
    const result = adapter.schema.safeParse(input);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues.map(issue => issue.path[0])).toEqual(expect.arrayContaining(["sprintId", "plannedStartDate", "plannedFinishDate"]));
    await expect(adapter.execute!(input)).rejects.toThrow();
    expect(actions.createItemAction).not.toHaveBeenCalled();
  });
  it("creates tasks through the Assistant without collecting an assignee", async () => {
    const adapter = operation("createItemAction");
    const input = { ...item, projectId, assigneeId: undefined };
    expect(adapter.schema.parse(input)).toMatchObject({ assigneeId: null });
    expect(operationInputSchema(adapter).required).not.toContain("assigneeId");
    await adapter.execute!(input);
    expect(actions.createItemAction).toHaveBeenCalledWith(projectId, null, expect.objectContaining({ assigneeId: null }));
  });

  it.each([
    { id: "createProjectAction", input: { name: "Launch", code: "APP", priority: "high", startDate: "2026-12-24", deadline: "2026-11-24" } },
    { id: "updateProjectAction", input: { projectId, name: "Launch", priority: "high", status: "active", memberIds: ["invalid"] } },
    { id: "changeProjectDateAction", input: { projectId, field: "deadline", to: "2026-12-25", reason: " " } },
    { id: "saveSprintAction", input: { projectId, name: "Sprint", startDate: "2026-02-30" } },
    { id: "createItemAction", input: { projectId, ...item, estimateHours: 0.3 } },
    { id: "updateItemAction", input: { itemId, ...item, estimateHours: 501 } },
    { id: "createItemAction", input: { projectId, ...item, plannedFinishDate: "2026-11-23" } },
    { id: "createItemAction", input: { projectId, ...item, sprintId: undefined } },
    { id: "createItemAction", input: { projectId, parentId: itemId, ...item, plannedStartDate: null } },
    { id: "proposeSubtaskAction", input: { parentId: itemId, title: "Child", estimateHours: 1, plannedStartDate: "2026-11-25", plannedFinishDate: "2026-11-24", reason: "Need" } },
    { id: "approveProposalAction", input: { itemId, estimateHours: 0.3, approve: true, range: { plannedStartDate: "2026-11-24", plannedFinishDate: "2026-11-25" } } },
    { id: "approveProposalAction", input: { itemId, estimateHours: 1, approve: false, note: " " } },
    { id: "approveProposalAction", input: { itemId, estimateHours: 1, approve: true } },
    { id: "approveProposalAction", input: { itemId, estimateHours: 1, approve: true, range: { plannedStartDate: "2026-11-25", plannedFinishDate: "2026-11-24" } } },
    { id: "approveProposalAction", input: { itemId, estimateHours: 1, approve: true, range: { plannedStartDate: "2026-02-30", plannedFinishDate: "2026-03-01" } } },
    { id: "approveProposalAction", input: { itemId, estimateHours: 1, approve: false, note: "No", decision: { estimateHours: 10 } } },
    { id: "addCommentAction", input: { itemId, body: " " } },
    { id: "deleteCommentAction", input: { commentId: "invalid" } },
    { id: "previewChangeRequestAction", input: { projectId, changes: [{ kind: "reestimate", itemId, estimateHours: 0.3 }] } },
    { id: "applyChangeRequestAction", input: { projectId, ...request, requestedAt: "2999-01-01" } },
    { id: "applyChangeRequestAction", input: { projectId, ...request, changes: [{ kind: "remove", itemId, hidden: true }] } },
    { id: "previewChangeRequestAction", input: { projectId, changes: [{ kind: "add", tempId: "draft", title: "Ship", assigneeId: userId, estimateHours: 1, priority: "high" }] } },
    { id: "reorderQueueAction", input: { orderedItemIds: ["invalid"] } },
    { id: "setBlockedByAction", input: { itemId, blockerIds: ["invalid"] } },
    { id: "deleteItemAction", input: { itemId, unexpected: true } },
  ])("$id rejects invalid contracts before invoking actions ($input)", async ({ id, input }) => {
    await expect(operation(id).execute!(input)).rejects.toThrow();
    expect(actions[id]).not.toHaveBeenCalled();
  });

  it("only exposes genuine read actions without confirmation", () => {
    expect(projectOperations.filter(adapter => adapter.readOnly).map(adapter => adapter.id).sort()).toEqual(["previewChangeRequestAction", "sprintChoicesAction"]);
  });

  it("preserves server permission failures", async () => {
    actions.deleteItemAction.mockResolvedValue({ ok: false, error: "Admin access required." });
    await expect(operation("deleteItemAction").execute!({ itemId })).resolves.toEqual({ ok: false, error: "Admin access required." });
  });
});

it("accepts membership deltas and rejects conflicting replacements", () => {
  const schema = operation("updateProjectAction").schema;
  const input = { projectId, name: "Launch", priority: "high", status: "active", addMemberIds: [userId] };
  expect(schema.safeParse(input).success).toBe(true);
  expect(schema.safeParse({ ...input, memberIds: [userId] }).success).toBe(false);
  expect(schema.safeParse({ ...input, removeMemberIds: [userId] }).success).toBe(false);
});
