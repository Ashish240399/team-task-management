import "server-only";
import { z } from "zod";
import { createProjectAction, updateProjectAction, changeProjectDateAction, deleteProjectAction } from "@/app/actions/projects";
import { sprintChoicesAction, saveSprintAction, deleteSprintAction } from "@/app/actions/sprints";
import { createItemAction, updateItemAction, updateItemDatesAction, decideItemDatesAction, proposeTaskAction, proposeSubtaskAction, approveProposalAction, addCommentAction, editCommentAction, deleteCommentAction, deleteItemAction } from "@/app/actions/items";
import { previewChangeRequestAction, applyChangeRequestAction, reorderQueueAction, setBlockedByAction } from "@/app/actions/planning";
import { projectSchema, projectEditSchema, dateChangeSchema, sprintSchema, itemSchema, itemDatesSchema, proposeSchema, taskProposalSchema, commentSchema, scheduleFields, changeRequestSchema } from "@/lib/validation";
import { WorkItem } from "@/server/models";
import type { DevelopmentRange } from "@/lib/domain/sprints";
import { defineOperation, type OperationDefinition } from "./operation-definition";

const recordId = z.string().regex(/^[0-9a-f]{24}$/i, "Choose a valid record");
const updateProjectSchema = projectEditSchema.omit({ memberIds: true }).safeExtend({
  projectId: recordId,
  memberIds: z.array(recordId).optional(),
  addMemberIds: z.array(recordId).optional(),
  removeMemberIds: z.array(recordId).optional(),
}).strict().superRefine((value, ctx) => {
  if (value.memberIds !== undefined && (value.addMemberIds !== undefined || value.removeMemberIds !== undefined)) {
    ctx.addIssue({ code: "custom", path: ["memberIds"], message: "Choose either a full member replacement or members to add/remove." });
  }
  if (value.addMemberIds?.some(id => value.removeMemberIds?.includes(id))) {
    ctx.addIssue({ code: "custom", path: ["removeMemberIds"], message: "A person cannot be both added and removed." });
  }
});

// The actions also check the actual sprint's working days and assignee capacity.
// Collect the dates first so missing data never reaches mutation confirmation.
function validateRange(value: DevelopmentRange, ctx: z.RefinementCtx) {
  if (!value.plannedStartDate) ctx.addIssue({ code: "custom", path: ["plannedStartDate"], message: "Set the development start date" });
  if (!value.plannedFinishDate) ctx.addIssue({ code: "custom", path: ["plannedFinishDate"], message: "Set the development finish date" });
  if (value.plannedStartDate && value.plannedFinishDate && value.plannedFinishDate < value.plannedStartDate) {
    ctx.addIssue({ code: "custom", path: ["plannedFinishDate"], message: "Development finish must be on or after its start" });
  }
}
const rangeSchema = scheduleFields.pick({ plannedStartDate: true, plannedFinishDate: true }).strict().superRefine(validateRange);
const createItemSchema = itemSchema.safeExtend({ projectId: recordId, parentId: recordId.nullable().optional() }).strict().superRefine((value, ctx) => {
  validateRange(value, ctx);
  if (!value.parentId && !value.sprintId) ctx.addIssue({ code: "custom", path: ["sprintId"], message: "Choose a sprint" });
});
const updateItemSchema = itemSchema.safeExtend({ itemId: recordId }).strict().superRefine(validateRange);
const proposalDecisionSchema = z.object({
  title: itemSchema.shape.title.optional(),
  description: z.string().trim().optional(),
  scopeConfirmed: z.boolean().optional(),
  scopeReason: z.string().trim().optional(),
  impactKey: z.string().optional(),
}).strict();
const approveProposalSchema = z.object({
  itemId: recordId,
  estimateHours: z.coerce.number().default(0),
  approve: z.boolean(),
  note: z.string().trim().optional(),
  range: rangeSchema.optional(),
  decision: proposalDecisionSchema.optional(),
}).strict().superRefine((value, ctx) => {
  if (!value.approve && !value.note) ctx.addIssue({ code: "custom", path: ["note"], message: "Say why the proposal is rejected" });
  if (value.approve) {
    const estimate = itemSchema.shape.estimateHours.safeParse(value.estimateHours);
    if (!estimate.success) ctx.addIssue({ code: "custom", path: ["estimateHours"], message: "Set an estimate in 0.25 hour steps, up to 500 hours" });
  }
  if (value.approve && !value.range) ctx.addIssue({ code: "custom", path: ["range"], message: "Set development start and finish dates" });
});

// Reuse each discriminated shared contract while rejecting hidden nested fields.
const sharedChanges = changeRequestSchema.shape.changes.element.options;
const changes = z.array(z.discriminatedUnion("kind", [
  sharedChanges[0].strict().superRefine((value, ctx) => {
    validateRange(value, ctx);
    if (!value.sprintId) ctx.addIssue({ code: "custom", path: ["sprintId"], message: "Choose a sprint" });
  }),
  sharedChanges[1].strict(),
  sharedChanges[2].strict(),
])).min(1, "Add at least one change");

export const projectOperations: OperationDefinition[] = [
  defineOperation({ id: "importTasksFromXlsx", title: "Import tasks from XLSX", schema: z.object({ projectId: recordId }).strict(), mode: "browser", browser: "xlsx" }),
  defineOperation({
    id: "createProjectAction", title: "Create project", schema: projectSchema.strict(), execute: input => createProjectAction(input),
    resultHref: (_input, data) => {
      const result = z.object({ id: recordId }).safeParse(data);
      return result.success ? `/projects/${result.data.id}` : undefined;
    },
  }),
  defineOperation({ id: "updateProjectAction", title: "Update project", schema: updateProjectSchema, execute: ({ projectId, addMemberIds, removeMemberIds, ...input }) => {
    if (addMemberIds || removeMemberIds || !input.memberIds) throw new Error("Review the resulting project membership before execution.");
    return updateProjectAction(projectId, { ...input, memberIds: input.memberIds });
  } }),
  defineOperation({ id: "deleteProjectAction", title: "Delete project and all its work", schema: z.object({ projectId: recordId }).strict(), execute: ({ projectId }) => deleteProjectAction(projectId), resultHref: () => "/projects" }),
  defineOperation({ id: "changeProjectDateAction", title: "Change project date", schema: dateChangeSchema.safeExtend({ projectId: recordId }).strict(), execute: ({ projectId, ...input }) => changeProjectDateAction(projectId, input) }),
  defineOperation({ id: "sprintChoicesAction", title: "List project sprints", schema: z.object({ projectId: recordId }).strict(), readOnly: true, execute: ({ projectId }) => sprintChoicesAction(projectId) }),
  defineOperation({ id: "saveSprintAction", title: "Save sprint", schema: sprintSchema.safeExtend({ projectId: recordId, sprintId: recordId.optional() }).strict(), execute: ({ projectId, sprintId, ...input }) => saveSprintAction(projectId, input, sprintId) }),
  defineOperation({ id: "deleteSprintAction", title: "Delete sprint", schema: z.object({ projectId: recordId, sprintId: recordId }).strict(), execute: ({ projectId, sprintId }) => deleteSprintAction(projectId, sprintId) }),
  defineOperation({ id: "createItemAction", title: "Create task or subtask", schema: createItemSchema, execute: ({ projectId, parentId, ...input }) => createItemAction(projectId, parentId ?? null, input) }),
  defineOperation({ id: "updateItemAction", title: "Update task or subtask", schema: updateItemSchema, execute: ({ itemId, ...input }) => updateItemAction(itemId, input) }),
  defineOperation({ id: "updateItemDatesAction", title: "Change development dates", schema: itemDatesSchema.safeExtend({ itemId: recordId }), execute: ({ itemId, ...dates }) => updateItemDatesAction(itemId, dates) }),
  defineOperation({ id: "decideItemDatesAction", title: "Review development date change", schema: z.object({ itemId: recordId, approve: z.boolean(), note: z.string().trim().max(2000).default("") }).strict(), execute: async ({ itemId, approve, note }) => {
    const item = await WorkItem.findById(itemId, { dateChangeRequest: 1 }).lean();
    return decideItemDatesAction(itemId, item?.dateChangeRequest?.id ?? "", approve, note);
  } }),
  defineOperation({ id: "proposeSubtaskAction", title: "Propose subtask", schema: proposeSchema.safeExtend({ parentId: recordId }).strict(), execute: ({ parentId, ...input }) => proposeSubtaskAction(parentId, input) }),
  defineOperation({ id: "proposeTaskAction", title: "Propose task", schema: taskProposalSchema.safeExtend({ projectId: recordId }).strict(), execute: ({ projectId, ...input }) => proposeTaskAction(projectId, input) }),
  defineOperation({ id: "approveProposalAction", title: "Review proposed task or subtask", schema: approveProposalSchema, execute: ({ itemId, estimateHours, approve, note, range, decision }) => approveProposalAction(itemId, estimateHours, approve, note, range, decision) }),
  defineOperation({ id: "addCommentAction", title: "Add item comment", schema: commentSchema.safeExtend({ itemId: recordId }).strict(), execute: ({ itemId, body }) => addCommentAction(itemId, body) }),
  defineOperation({ id: "editCommentAction", title: "Edit item comment", schema: commentSchema.safeExtend({ commentId: recordId }).strict(), execute: ({ commentId, body }) => editCommentAction(commentId, body) }),
  defineOperation({ id: "deleteCommentAction", title: "Delete item comment", schema: z.object({ commentId: recordId }).strict(), execute: ({ commentId }) => deleteCommentAction(commentId) }),
  defineOperation({ id: "deleteItemAction", title: "Delete task or subtask", schema: z.object({ itemId: recordId }).strict(), execute: ({ itemId }) => deleteItemAction(itemId) }),
  defineOperation({ id: "previewChangeRequestAction", title: "Preview change request", schema: z.object({ projectId: recordId, changes }).strict(), readOnly: true, execute: ({ projectId, changes }) => previewChangeRequestAction(projectId, changes) }),
  defineOperation({ id: "applyChangeRequestAction", title: "Apply change request", schema: changeRequestSchema.safeExtend({ projectId: recordId, changes }).strict(), execute: ({ projectId, ...input }) => applyChangeRequestAction(projectId, input) }),
  defineOperation({ id: "reorderQueueAction", title: "Reorder work queue", schema: z.object({ orderedItemIds: z.array(recordId) }).strict(), execute: ({ orderedItemIds }) => reorderQueueAction(orderedItemIds) }),
  defineOperation({ id: "setBlockedByAction", title: "Set task blockers", schema: z.object({ itemId: recordId, blockerIds: z.array(recordId) }).strict(), execute: ({ itemId, blockerIds }) => setBlockedByAction(itemId, blockerIds) }),
];
