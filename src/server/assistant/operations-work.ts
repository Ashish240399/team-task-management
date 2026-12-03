import "server-only";
import { z } from "zod";
import * as work from "@/app/actions/work";
import * as issues from "@/app/actions/issues";
import * as time from "@/app/actions/time";
import { convertDependencyAction, fixCommitLinkAction } from "@/app/actions/admin";
import { correctionSchema, dependencySchema, issueCommentSchema, issueSchema, itemSchema, manualEntrySchema, scheduleFields } from "@/lib/validation";
import { parseBranch } from "@/lib/domain/branch";
import { parseCommitLink } from "@/lib/domain/commits";
import type { DepAction } from "@/lib/domain/dependencies";
import type { IssueAction } from "@/lib/domain/issues";
import { STATUSES } from "@/lib/domain/workflow";
import { defineOperation, type OperationDefinition } from "./operation-definition";

const id = manualEntrySchema.shape.itemId;
const itemTarget = z.object({ itemId: id }).strict();
const logTarget = z.object({ logId: id }).strict();
const branch = z.string().refine(value => parseBranch(value).ok, "Enter a valid git branch name or branch link");
const commitUrl = z.string().refine(value => parseCommitLink(value).ok, "Paste a valid HTTPS commit link");
const note = z.string().trim();
const requiredNote = note.min(1, "Give a reason");
const depActions = ["acknowledge", "deliver", "resolve", "reject", "withdraw"] as const satisfies readonly DepAction[];
const issueActions = ["fix", "verify", "reopen", "notABug"] as const satisfies readonly IssueAction[];

const dependencyActionSchema = z.object({ dependencyId: id, action: z.enum(depActions), note: note.optional() }).strict()
  .superRefine((input, ctx) => {
    if ((input.action === "deliver" || input.action === "reject") && !input.note) {
      ctx.addIssue({ code: "custom", path: ["note"], message: input.action === "deliver" ? "Add a note about what you delivered" : "Say what's still missing" });
    }
  });
const issueActionSchema = z.object({ issueId: id, action: z.enum(issueActions), comment: issueCommentSchema.shape.comment.optional() }).strict()
  .superRefine((input, ctx) => {
    if (input.action !== "verify" && !input.comment) {
      ctx.addIssue({ code: "custom", path: ["comment"], message: "Explain this issue change" });
    }
  });
const decisionFields = z.object({ approve: z.boolean(), note: note.optional() });
const manualDecisionSchema = decisionFields.extend({ logId: id }).strict()
  .superRefine((input, ctx) => {
    if (!input.approve && !input.note) ctx.addIssue({ code: "custom", path: ["note"], message: "Say why you're rejecting it" });
  });
const correctionDecisionSchema = decisionFields.extend({ correctionId: id }).strict()
  .superRefine((input, ctx) => {
    if (!input.approve && !input.note) ctx.addIssue({ code: "custom", path: ["note"], message: "Say why you're rejecting it" });
  });
const convertDependencySchema = scheduleFields.extend({
  dependencyId: id, title: itemSchema.shape.title, estimateHours: itemSchema.shape.estimateHours,
  sprintId: scheduleFields.shape.sprintId.unwrap(),
  plannedStartDate: scheduleFields.shape.plannedStartDate.unwrap().unwrap(),
  plannedFinishDate: scheduleFields.shape.plannedFinishDate.unwrap().unwrap(),
}).strict().refine(input => input.plannedFinishDate >= input.plannedStartDate, {
  path: ["plannedFinishDate"], message: "Development finish must be on or after its start",
});

/** Only adapts inputs; authorization, transactions, QA gates and dates stay in the original actions. */
export const workOperations: OperationDefinition[] = [
  defineOperation({
    id: "startTimerAction", title: "Start or resume work timer",
    schema: itemTarget.extend({ confirmSwitch: z.boolean().default(false), branch: branch.optional() }),
    execute: ({ itemId, confirmSwitch, branch }) => work.startTimerAction(itemId, confirmSwitch, branch),
  }),
  defineOperation({
    id: "setBranchAction", title: "Set work item branch", schema: itemTarget.extend({ branch }),
    execute: ({ itemId, branch }) => work.setBranchAction(itemId, branch),
  }),
  defineOperation({
    id: "pauseTimerAction", title: "Pause a task timer", schema: itemTarget.extend({ reason: note.optional() }),
    execute: ({ reason, itemId }) => work.pauseTimerAction(reason, itemId),
  }),
  defineOperation({
    id: "markPartialAction", title: "Mark task partially complete", schema: itemTarget,
    execute: ({ itemId }) => work.markPartialAction(itemId),
  }),
  defineOperation({
    id: "completeAction", title: "Submit completed work",
    schema: itemTarget.extend({
      commits: z.array(z.object({ url: commitUrl, description: requiredNote }).strict()).default([]).describe("Optional commit links. Leave empty when the completed work has no commits."),
      fixDescription: note.optional(), note: note.optional(), qaReady: z.boolean(), branch: branch.optional(),
    }),
    execute: ({ itemId, ...input }) => work.completeAction(itemId, input),
  }),
  defineOperation({
    id: "startQaAction", title: "Start QA testing", schema: itemTarget.extend({ confirmSwitch: z.boolean().default(false) }),
    execute: ({ itemId, confirmSwitch }) => work.startQaAction(itemId, confirmSwitch),
  }),
  defineOperation({
    id: "finishTestingAction", title: "Finish QA (Done / Send back to developer)", schema: itemTarget,
    execute: ({ itemId }) => work.finishTestingAction(itemId),
  }),
  defineOperation({
    id: "raiseDependencyAction", title: "Raise dependency", schema: dependencySchema.safeExtend({ itemId: id }).strict(),
    execute: ({ itemId, ...input }) => work.raiseDependencyAction(itemId, input),
  }),
  defineOperation({
    id: "dependencyAction", title: "Update dependency", schema: dependencyActionSchema,
    execute: ({ dependencyId, action, note }) => work.dependencyAction(dependencyId, action, note),
  }),
  defineOperation({
    id: "overrideStatusAction", title: "Override work item status", schema: itemTarget.extend({ status: z.enum(STATUSES), reason: requiredNote }),
    execute: ({ itemId, status, reason }) => work.overrideStatusAction(itemId, status, reason),
  }),
  defineOperation({
    id: "createIssueAction", title: "Create issue", schema: issueSchema.extend({ itemId: id }).strict(),
    execute: ({ itemId, ...input }) => issues.createIssueAction(itemId, input),
  }),
  defineOperation({
    id: "issueAction", title: "Update issue", schema: issueActionSchema,
    execute: ({ issueId, action, comment }) => issues.issueAction(issueId, action, comment),
  }),
  defineOperation({
    id: "issueCommentAction", title: "Comment on issue", schema: issueCommentSchema.extend({ issueId: id }).strict(),
    execute: ({ issueId, comment }) => issues.issueCommentAction(issueId, comment),
  }),
  defineOperation({
    id: "addManualEntryAction", title: "Add manual time entry", schema: manualEntrySchema.strict(),
    execute: input => time.addManualEntryAction(input),
  }),
  defineOperation({
    id: "requestCorrectionAction", title: "Request time correction", schema: correctionSchema.extend({ logId: id }).strict(),
    execute: ({ logId, ...input }) => time.requestCorrectionAction(logId, input),
  }),
  defineOperation({
    id: "decideManualEntryAction", title: "Approve or reject manual time", schema: manualDecisionSchema,
    execute: ({ logId, approve, note }) => time.decideManualEntryAction(logId, approve, note),
  }),
  defineOperation({
    id: "decideCorrectionAction", title: "Approve or reject time correction", schema: correctionDecisionSchema,
    execute: ({ correctionId, approve, note }) => time.decideCorrectionAction(correctionId, approve, note),
  }),
  defineOperation({
    id: "adminEditLogAction", title: "Edit time entry", schema: correctionSchema.extend({ logId: id }).strict(),
    execute: ({ logId, ...input }) => time.adminEditLogAction(logId, input),
  }),
  defineOperation({
    id: "markReviewedAction", title: "Mark time entry reviewed", schema: logTarget,
    execute: ({ logId }) => time.markReviewedAction(logId),
  }),
  defineOperation({
    id: "convertDependencyAction", title: "Convert dependency to task",
    schema: convertDependencySchema,
    execute: ({ dependencyId, ...input }) => convertDependencyAction(dependencyId, input),
  }),
  defineOperation({
    id: "fixCommitLinkAction", title: "Correct submitted commit link",
    schema: z.object({ submissionId: id, commitIndex: z.number().int().min(0).describe("Internal array position of the existing commit. Derive it from the selected link in the resolved submission; ask which existing commit link if ambiguous, never ask for an array index."), url: commitUrl }).strict(),
    execute: ({ submissionId, commitIndex, url }) => fixCommitLinkAction(submissionId, commitIndex, url),
  }),
];
