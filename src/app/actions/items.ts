"use server";
import { randomUUID } from "node:crypto";
import { withItemPlanning, withProjectPlanning } from "@/server/planning-transaction";
import { revalidatePath } from "next/cache";
import { Types } from "mongoose";
import { connectDb } from "@/server/db";
import { actor, adminActor, UserError } from "@/server/auth";
import { run } from "@/server/action";
import { activity, audit, notify } from "@/server/audit";
import { Comment, Project, Sprint, TimeLog, User, WorkItem } from "@/server/models";
import { assertCanView, assertCanViewItem, loadItem, recomputeParent } from "@/server/work";
import { commentSchema, itemSchema, itemDatesSchema, proposeSchema, taskProposalSchema } from "@/lib/validation";
import { isFinished } from "@/lib/domain/workflow";
import { extractMentions } from "@/lib/domain/mentions";
import { defaultOrigin, resolveOrigin } from "@/lib/domain/origin";
import { remainderAfterFirstSubtask } from "@/lib/domain/subtasks";
import { proposalImpact, type ProposalDecision } from "@/lib/domain/proposals";
import { saveBaseline } from "@/server/baseline";
import { canViewItem, canWorkOnItem, canDevelop } from "@/lib/domain/permissions";
import { loadProjectSprint, validateItemSchedule } from "@/server/sprints";
import { developmentRangeError, rollupSchedule, shiftDevelopmentRange, type DevelopmentRange } from "@/lib/domain/sprints";
import { z } from "zod";
import { deleteWorkItems } from "@/server/deletion";

type ItemInput = z.input<typeof itemSchema>;
const refresh = () => revalidatePath("/", "layout");
const href = (projectId: unknown, id: unknown) => `/items/${id}`;

async function assertMember(projectId: string | Types.ObjectId, userId: string | null) {
  const p = await Project.findById(projectId, { memberIds: 1 }).lean();
  if (!p) throw new UserError("Project not found.");
  if (!userId) return p;
  if (!(p.memberIds ?? []).some((m: Types.ObjectId) => m.equals(userId))) throw new UserError("Add this person to the project first.");
  const person = await User.findById(userId, { roles: 1, isActive: 1 }).lean();
  if (!person?.isActive || !canDevelop({ roles: person.roles ?? [] })) throw new UserError("Choose an active developer from this project. QA testers are added to the project.");
  return p;
}

/** The first approved child transfers the parent's executable scope without losing it. */
async function prepareTaskSplit(parent: Awaited<ReturnType<typeof loadItem>>, hours: number, range: DevelopmentRange) {
  const first = !(await WorkItem.exists({ parentId: parent._id, isProposed: false }));
  if (!first) return { remainderHours: 0, remainder: null };
  if (await TimeLog.exists({ workItemId: parent._id })) throw new UserError("Time is already logged on this task, so it can't be split into subtasks.");
  const remainderHours = remainderAfterFirstSubtask(parent.estimateHours ?? 0, hours);
  if (!remainderHours) return { remainderHours: 0, remainder: null };
  const schedule = await validateItemSchedule(parent.projectId, {
    sprintId: String(parent.sprintId), assigneeId: parent.assigneeId?.toString(), estimateHours: remainderHours,
    plannedStartDate: parent.plannedStartDate ?? range.plannedStartDate, plannedFinishDate: parent.plannedFinishDate ?? range.plannedFinishDate,
  }, parent);
  return { remainderHours, remainder: { ...schedule, title: `Remaining work — ${parent.title}`.slice(0, 200), description: `Unallocated part of the task's ${parent.estimateHours} h estimate. Split it further or adjust it.`, priority: parent.priority, assigneeId: parent.assigneeId, estimateHours: remainderHours, qaRequired: parent.qaRequired, projectId: parent.projectId, parentId: parent._id, type: "subtask" } };
}

export async function createItemAction(projectId: string, parentId: string | null, input: ItemInput) {
  return run(() => withProjectPlanning(projectId, async () => {
    await connectDb();
    const admin = await adminActor();
    const v = itemSchema.parse(input);
    await assertMember(projectId, v.assigneeId);
    let parent: Awaited<ReturnType<typeof loadItem>> | null = null;
    if (parentId) {
      parent = await loadItem(parentId);
      if (String(parent.projectId) !== projectId) throw new UserError("The parent task belongs to a different project.");
      if (parent.parentId) throw new UserError("Subtasks can't have their own subtasks.");
      if (parent.isProposed) throw new UserError("Approve the task before adding subtasks.");
    }
    const schedule = await validateItemSchedule(projectId, v, parent);
    const { remainderHours, remainder } = parent ? await prepareTaskSplit(parent, v.estimateHours, schedule) : { remainderHours: 0, remainder: null };
    // Who asked and when (tasks only — subtasks take their task's).
    const { origin, requestedBy, requestedAt, ...fields } = v;
    const request = parentId
      ? {}
      : { origin: origin ?? defaultOrigin(), requestedBy: requestedBy ?? admin.name, requestedAt: requestedAt ? new Date(requestedAt) : new Date() };
    const item = await WorkItem.create({ ...fields, ...schedule, ...request, projectId, parentId, type: parentId ? "subtask" : "task" });
    await activity(item.id, admin.id, `created this ${item.type} (est ${v.estimateHours} h)`);
    await audit(admin.id, "workItem", item.id, "create", null, v);
    await notify([v.assigneeId], { type: "assigned", text: `You were assigned "${item.title}" (${v.estimateHours} h)`, href: href(projectId, item._id) }, admin.id);
    // BUG-02: the task's estimate becomes the sum of its subtasks. Keep the approved scope the first
    // subtask doesn't cover as a "Remaining" subtask instead of silently dropping it.
    if (remainder) {
      const rest = await WorkItem.create(remainder);
      await activity(rest.id, admin.id, `created to keep ${remainderHours} h of the task's estimate`);
      await audit(admin.id, "workItem", rest.id, "create", null, { remainderOf: parent!.id, estimateHours: remainderHours });
    }
    await recomputeParent(item.parentId);
    refresh();
    return { id: item.id as string, remainderHours };
  }));
}

export async function updateItemAction(itemId: string, input: ItemInput) {
  return run(() => withItemPlanning(itemId, async () => {
    await connectDb();
    const admin = await adminActor();
    const v = itemSchema.parse(input);
    const item = await loadItem(itemId);
    if (item.assigneeId && !v.assigneeId && (item.status !== "todo" || await TimeLog.exists({ workItemId: item._id }))) throw new UserError("Only unstarted work with no logged time can be made unassigned.");
    await assertMember(item.projectId, v.assigneeId);
    const children = item.parentId ? [] : await WorkItem.find({ parentId: item._id }).lean();
    const approved = children.filter((c) => !c.isProposed);
    const inheritedParent = item.parentId ? await loadItem(String(item.parentId)) : null;
    const requestedSprintId = v.sprintId ?? String(item.sprintId ?? "");
    const moving = requestedSprintId !== String(item.sprintId);
    const childUpdates: { id: string; sprintId: string; plannedStartDate?: string; plannedFinishDate?: string }[] = [];
    let schedule;
    if (approved.length) {
      if (moving && !v.rescheduleSubtasks) throw new UserError("Confirm shifting the subtask development dates when moving this task to another sprint.");
      const from = moving ? await Sprint.findById(item.sprintId).lean() : null;
      const to = moving ? await Sprint.findById(requestedSprintId).lean() : null;
      if (moving && (!from || !to || String(to.projectId) !== String(item.projectId))) throw new UserError("Choose a sprint from this project.");
      if (moving) for (const child of approved) {
        try {
          const rangeError = developmentRangeError(from!.workingDates, child, from!);
          if (rangeError) throw new UserError(rangeError);
          let range: ReturnType<typeof shiftDevelopmentRange>;
          try { range = shiftDevelopmentRange(from!.workingDates, to!.workingDates, child, from!, to!); }
          catch (error) { throw new UserError((error as Error).message); }
          const validated = await validateItemSchedule(item.projectId, { ...range, sprintId: requestedSprintId, estimateHours: child.estimateHours, assigneeId: child.assigneeId?.toString() });
          childUpdates.push({ id: String(child._id), ...validated });
        } catch (error) {
          if (!(error instanceof UserError)) throw error;
          const assignee = await User.findById(child.assigneeId, { name: 1 }).lean();
          throw new UserError(`Cannot move “${child.title}” (${assignee?.name ?? String(child.assigneeId)}): ${error.message}`);
        }
      }
      const rolled = rollupSchedule(moving ? childUpdates : approved);
      schedule = { sprintId: requestedSprintId, plannedStartDate: rolled.plannedStartDate, plannedFinishDate: rolled.plannedFinishDate };
    } else {
      schedule = await validateItemSchedule(item.projectId, { ...v, sprintId: requestedSprintId }, inheritedParent);
    }
    if (moving) for (const child of children.filter((c) => c.isProposed)) childUpdates.push({ id: String(child._id), sprintId: requestedSprintId });
    const before = { title: item.title, assigneeId: item.assigneeId?.toString(), estimateHours: item.estimateHours, priority: item.priority, qaRequired: item.qaRequired, sprintId: String(item.sprintId), plannedStartDate: item.plannedStartDate, plannedFinishDate: item.plannedFinishDate };
    const project = await Project.findById(item.projectId, { status: 1 }).lean();
    const emptyPlan = before.estimateHours === 0 && !item.plannedStartDate && !item.plannedFinishDate;
    if (project?.status === "active" && before.estimateHours !== v.estimateHours && !item.isProposed && !item.parentId && !approved.length && !emptyPlan) {
      throw new UserError("This project is Active — change a task's estimate through a Change Request (subtasks can be edited directly).");
    }
    const reassigned = (before.assigneeId ?? null) !== v.assigneeId;
    const prevReq = resolveOrigin(item, admin.name);
    const { origin, requestedBy, requestedAt, ...fields } = v;
    Object.assign(item, fields, schedule);
    if (approved.length) item.estimateHours = approved.reduce((sum, child) => sum + child.estimateHours, 0);
    if (!item.parentId && origin) Object.assign(item, { origin, requestedBy, requestedAt: requestedAt ? new Date(requestedAt) : item.requestedAt });
    if (!item.parentId && v.origin && (v.origin !== prevReq.origin || v.requestedBy !== prevReq.requestedBy)) {
      await activity(item.id, admin.id, `marked as ${v.origin === "original" ? "original scope" : v.origin === "late_missed" ? "late — missed" : "late — requested"} by ${v.requestedBy ?? prevReq.requestedBy}`);
    }
    await item.save();
    if (moving && childUpdates.length) await WorkItem.bulkWrite(childUpdates.map(({ id, ...values }) => ({ updateOne: { filter: { _id: id, parentId: item._id }, update: { $set: values } } })));
    await recomputeParent(item.parentId);
    if (reassigned) {
      const u = v.assigneeId ? await User.findById(v.assigneeId, { name: 1 }).lean() : null;
      await activity(item.id, admin.id, u ? `reassigned to ${u.name}` : "made available for project developers to take");
      await notify([v.assigneeId], { type: "assigned", text: `You were assigned "${item.title}"`, href: href(item.projectId, item._id) }, admin.id);
    }
    if (before.estimateHours !== v.estimateHours) await activity(item.id, admin.id, `changed estimate ${before.estimateHours} h → ${v.estimateHours} h`);
    await audit(admin.id, "workItem", item.id, "update", before, { ...v, ...schedule, childUpdates });
    refresh();
  }));
}

export async function updateItemDatesAction(itemId: string, input: z.input<typeof itemDatesSchema>) {
  return run(() => withItemPlanning(itemId, async () => {
    await connectDb();
    const user = await actor();
    const dates = itemDatesSchema.parse(input);
    const item = await loadItem(itemId);
    await assertCanViewItem(user, item);
    if (!canDevelop(user) || (!user.isAdmin && item.assigneeId && !item.assigneeId.equals(user.id))) throw new UserError("Request date changes on your own or unassigned project work.");
    if (item.isProposed || isFinished(item.status)) throw new UserError("Change dates on approved, unfinished work.");
    if (await WorkItem.exists({ parentId: item._id, isProposed: false })) throw new UserError("Change the subtask dates. The parent task dates follow its subtasks.");
    const parent = item.parentId ? await loadItem(String(item.parentId)) : null;
    const schedule = await validateItemSchedule(item.projectId, { ...dates, sprintId: item.sprintId?.toString(), assigneeId: item.assigneeId?.toString(), estimateHours: item.estimateHours }, parent);
    const before = { plannedStartDate: item.plannedStartDate, plannedFinishDate: item.plannedFinishDate };
    if (!user.isAdmin) {
      if (item.dateChangeRequest) throw new UserError("A date change is already waiting for admin approval.");
      item.dateChangeRequest = { id: randomUUID(), requestedBy: new Types.ObjectId(user.id), requestedAt: new Date(), sprintId: item.sprintId!, assigneeId: item.assigneeId ?? null, previousStartDate: item.plannedStartDate ?? null, previousFinishDate: item.plannedFinishDate ?? null, plannedStartDate: schedule.plannedStartDate, plannedFinishDate: schedule.plannedFinishDate };
      await item.save();
      await activity(item.id, user.id, `requested development dates ${schedule.plannedStartDate} – ${schedule.plannedFinishDate}`);
      await audit(user.id, "workItem", item.id, "request_dates", before, item.dateChangeRequest);
      const admins = await User.find({ roles: "admin", isActive: true }, { _id: 1 }).lean();
      await notify(admins.map(admin => String(admin._id)), { type: "date_change_requested", text: `${user.name} requested new development dates for “${item.title}”.`, href: "/approvals" }, user.id);
      refresh();
      return { pendingApproval: true };
    }
    Object.assign(item, schedule);
    await item.save();
    await recomputeParent(item.parentId);
    await activity(item.id, user.id, `changed development dates from ${before.plannedStartDate ?? "unplanned"} – ${before.plannedFinishDate ?? "unplanned"} to ${schedule.plannedStartDate} – ${schedule.plannedFinishDate}`);
    await audit(user.id, "workItem", item.id, "reschedule", before, dates);
    refresh();
    return { pendingApproval: false };
  }));
}

export async function decideItemDatesAction(itemId: string, requestId: string, approve: boolean, note = "") {
  return run(() => withItemPlanning(itemId, async () => {
    await connectDb();
    const admin = await adminActor();
    z.string().uuid().parse(requestId);
    z.boolean().parse(approve);
    const reason = z.string().trim().max(2000).parse(note);
    const item = await loadItem(itemId);
    const request = item.dateChangeRequest;
    if (!request || request.id !== requestId) throw new UserError("This date-change request has already been reviewed or replaced. Refresh the page.");
    if (approve) {
      if (String(request.sprintId) !== String(item.sprintId) || String(request.assigneeId ?? "") !== String(item.assigneeId ?? "") || request.previousStartDate !== (item.plannedStartDate ?? null) || request.previousFinishDate !== (item.plannedFinishDate ?? null)) throw new UserError("The sprint, assignee or dates changed after this request. Reject it and ask for a fresh request.");
      if (item.isProposed || isFinished(item.status) || await WorkItem.exists({ parentId: item._id, isProposed: false })) throw new UserError("This item can no longer be rescheduled. Reject the request and review its current work.");
      await assertMember(item.projectId, String(request.requestedBy));
      const dates = itemDatesSchema.parse({ plannedStartDate: request.plannedStartDate, plannedFinishDate: request.plannedFinishDate });
      const parent = item.parentId ? await loadItem(String(item.parentId)) : null;
      const schedule = await validateItemSchedule(item.projectId, { ...dates, sprintId: item.sprintId?.toString(), assigneeId: item.assigneeId?.toString(), estimateHours: item.estimateHours }, parent);
      Object.assign(item, schedule);
    }
    const snapshot = {
      id: request.id, requestedBy: String(request.requestedBy), requestedAt: request.requestedAt,
      sprintId: String(request.sprintId), assigneeId: request.assigneeId?.toString() ?? null,
      previousStartDate: request.previousStartDate, previousFinishDate: request.previousFinishDate,
      plannedStartDate: request.plannedStartDate, plannedFinishDate: request.plannedFinishDate,
    };
    item.dateChangeRequest = null;
    await item.save();
    if (approve) await recomputeParent(item.parentId);
    await activity(item.id, admin.id, `${approve ? "approved" : "rejected"} the development date change${reason ? ` — ${reason}` : ""}`);
    await audit(admin.id, "workItem", item.id, approve ? "approve_dates" : "reject_dates", snapshot, { plannedStartDate: item.plannedStartDate, plannedFinishDate: item.plannedFinishDate, reason });
    await notify([String(request.requestedBy)], { type: "date_change_decided", text: `Your date change for “${item.title}” was ${approve ? "approved" : "rejected"}${reason ? ` — ${reason}` : "."}`, href: href(item.projectId, item._id) }, admin.id);
    refresh();
  }));
}

export async function proposeTaskAction(projectId: string, input: z.input<typeof taskProposalSchema>) {
  return run(() => withProjectPlanning(projectId, async () => {
    await connectDb();
    const user = await actor();
    if (!canDevelop(user)) throw new UserError("Only developers can propose tasks. QA testers test work after submission.");
    const v = taskProposalSchema.parse(input);
    const project = await assertCanView(user, projectId);
    if (project.archived || !["planning", "active", "on_hold"].includes(project.status)) throw new UserError("Tasks can only be proposed in a live project.");
    const schedule = await validateItemSchedule(projectId, { ...v, assigneeId: user.id });
    const { reason, ...fields } = v;
    const item = await WorkItem.create({ ...fields, ...schedule, projectId, parentId: null, type: "task", assigneeId: user.id, priority: "medium", qaRequired: true, status: "todo", isProposed: true, proposedBy: user.id, proposalRequest: { ...fields, reason }, origin: "original", requestedBy: user.name, requestedAt: new Date() });
    await activity(item.id, user.id, `proposed this task (est ${v.estimateHours} h)`);
    await audit(user.id, "workItem", item.id, "propose_task", null, v);
    const admins = await User.find({ roles: "admin", isActive: true }, { _id: 1 }).lean();
    await notify(admins.map((admin) => String(admin._id)), { type: "proposed_task", text: `${user.name} proposed a task: "${v.title}"`, href: href(projectId, item._id) });
    refresh();
    return { id: item.id as string };
  }));
}

export async function proposeSubtaskAction(parentId: string, input: z.input<typeof proposeSchema>) {
  return run(() => withItemPlanning(parentId, async () => {
    await connectDb();
    const user = await actor();
    const v = proposeSchema.parse(input);
    const parent = await loadItem(parentId);
    await assertCanView(user, parent.projectId);
    if (!canWorkOnItem(user, { assigneeId: parent.assigneeId?.toString() })) throw new UserError("Only the task's developer can propose subtasks.");
    if (parent.parentId) throw new UserError("Subtasks can't have their own subtasks.");
    if (parent.isProposed) throw new UserError("Wait for the task to be approved before proposing subtasks.");
    if (!parent.assigneeId?.equals(user.id)) throw new UserError("You can only propose subtasks under your own task.");
    if (!parent.sprintId) throw new UserError("Assign this task to a sprint before proposing subtasks.");
    const sprint = await loadProjectSprint(parent.projectId, String(parent.sprintId));
    const rangeError = developmentRangeError(sprint.workingDates, v, sprint);
    if (rangeError) throw new UserError(rangeError);
    const item = await WorkItem.create({ ...v, proposalRequest: v, projectId: parent.projectId, sprintId: parent.sprintId, parentId, type: "subtask", assigneeId: user.id, isProposed: true, proposedBy: user.id, priority: parent.priority });
    await activity(parent.id, user.id, `proposed a subtask "${v.title}"`);
    await audit(user.id, "workItem", item.id, "propose_subtask", null, v);
    const admins = await User.find({ roles: "admin", isActive: true }, { _id: 1 }).lean();
    await notify(admins.map((a) => a._id.toString()), { type: "proposed_subtask", text: `${user.name} proposed a subtask: "${v.title}"`, href: href(parent.projectId, item._id) });
    refresh();
  }));
}

export async function approveProposalAction(itemId: string, estimateHours: number, approve: boolean, note?: string, range?: DevelopmentRange, decision?: ProposalDecision) {
  return run(() => withItemPlanning(itemId, async () => {
    await connectDb();
    const admin = await adminActor();
    const item = await loadItem(itemId);
    if (!item.isProposed) throw new UserError("This proposal was already handled.");
    const request = { title: item.proposalRequest?.title ?? item.title, description: item.proposalRequest?.description ?? item.description, estimateHours: item.proposalRequest?.estimateHours ?? item.estimateHours, plannedStartDate: item.proposalRequest?.plannedStartDate ?? item.plannedStartDate ?? null, plannedFinishDate: item.proposalRequest?.plannedFinishDate ?? item.plannedFinishDate ?? null, reason: item.proposalRequest?.reason ?? "" };
    const proposalSnapshot = { title: item.title, request, proposedBy: item.proposedBy, createdAt: item.createdAt, projectId: item.projectId, sprintId: item.sprintId, parentId: item.parentId };
    if (!approve) {
      // BUG-46: the person hears why.
      if (!note?.trim()) throw new UserError("Say why you're rejecting it — the person will see this.");
      if (item.parentId) await WorkItem.deleteOne({ _id: item._id });
      else await deleteWorkItems(item.projectId, [item._id]);
      await notify([item.proposedBy?.toString()], { type: "proposal_rejected", text: `Your proposed ${item.parentId ? "subtask" : "task"} "${item.title}" was not approved: ${note.trim()}` });
      await audit(admin.id, "workItem", item.id, "reject_proposal", proposalSnapshot, { reason: note.trim(), decidedAt: new Date() });
      refresh();
      return;
    }
    if (!(estimateHours > 0) || estimateHours > 500 || !Number.isInteger(estimateHours * 4)) throw new UserError("Set an estimate in 0.25 h steps, up to 500 h.");
    const parent = item.parentId ? await loadItem(String(item.parentId)) : null;
    if (parent?.isProposed) throw new UserError("Approve the parent task before approving its subtasks.");
    const project = await Project.findById(item.projectId).lean();
    if (!parent && (!project || project.archived || !["planning", "active", "on_hold"].includes(project.status))) throw new UserError("Tasks can only be approved in a live project.");
    const schedule = await validateItemSchedule(item.projectId, { ...range, sprintId: String(item.sprintId ?? ""), assigneeId: String(item.assigneeId), estimateHours }, parent);
    const split = parent ? await prepareTaskSplit(parent, estimateHours, schedule) : null;
    const children = parent ? await WorkItem.find({ parentId: parent._id, isProposed: false }).lean() : [];
    const impact = parent ? proposalImpact(parent, children, { ...schedule, estimateHours }) : null;
    if (impact?.requiresScopeApproval && (!decision?.scopeConfirmed || !decision.scopeReason?.trim())) throw new UserError("Explicitly approve the scope increase and provide a reason.");
    if (impact?.requiresScopeApproval && decision?.impactKey !== impact.key) throw new UserError("The task plan changed. Refresh and review the scope increase again.");
    const title = decision?.title === undefined ? item.title : z.string().trim().min(1).max(200).parse(decision.title);
    const description = decision?.description === undefined ? item.description : z.string().trim().parse(decision.description);
    const before = parent ? { estimateHours: parent.estimateHours, plannedStartDate: parent.plannedStartDate, plannedFinishDate: parent.plannedFinishDate } : null;
    if (parent && impact) {
      if (!parent.originalPlan) parent.originalPlan = before;
      parent.estimateHours = impact.resultingHours;
      await parent.save();
    }
    const decisionRecord = { by: new Types.ObjectId(admin.id), at: new Date(), scopeReason: decision?.scopeReason?.trim() ?? "", before, after: { title, description, estimateHours, ...schedule, impact } };
    if (!item.proposalRequest) item.proposalRequest = request;
    item.proposalDecision = decisionRecord;
    item.title = title;
    item.description = description;
    Object.assign(item, schedule);
    item.isProposed = false;
    item.estimateHours = estimateHours;
    await item.save();
    if (split?.remainder) {
      const rest = await WorkItem.create(split.remainder);
      await activity(rest.id, admin.id, `created to keep ${split.remainderHours} h of the task's estimate`);
      await audit(admin.id, "workItem", rest.id, "create", null, { remainderOf: parent!.id, estimateHours: split.remainderHours });
    }
    await activity(item.id, admin.id, `approved this ${item.parentId ? "subtask" : "task"} (est ${estimateHours} h)`);
    await audit(admin.id, "workItem", item.id, "approve_proposal", { ...proposalSnapshot, parent: before }, { ...decisionRecord, impact });
    const recipients = [...new Set([item.proposedBy?.toString(), item.assigneeId?.toString()].filter((id): id is string => !!id))];
    await notify(recipients, { type: "proposal_approved", text: `${item.parentId ? "Subtask" : "Task"} "${item.title}" was approved (${estimateHours} h, ${schedule.plannedStartDate} to ${schedule.plannedFinishDate}).${decision?.scopeReason?.trim() ? ` Reason: ${decision.scopeReason.trim()}` : ""}`, href: href(item.projectId, item._id) }, admin.id);
    await recomputeParent(item.parentId);
    if (project?.status === "active") await saveBaseline(item.projectId, null);
    refresh();
  }));
}

export async function addCommentAction(itemId: string, body: string) {
  return run(async () => {
    await connectDb();
    const user = await actor();
    const v = commentSchema.parse({ body });
    const item = await loadItem(itemId);
    const project = await assertCanViewItem(user, item);
    const members = await User.find({ $or: [{ _id: { $in: project.memberIds ?? [] } }, { roles: "admin" }] }, { username: 1, roles: 1 }).lean();
    const allowedMentions = members.filter((m) => canViewItem({ id: String(m._id), roles: m.roles ?? [] }, { assigneeId: item.assigneeId?.toString() }));
    const mentions = extractMentions(v.body, allowedMentions.map((m) => ({ id: m._id.toString(), username: m.username })));
    await Comment.create({ workItemId: item._id, authorId: user.id, body: v.body, mentions });
    await notify(mentions, { type: "mention", text: `${user.name} mentioned you on "${item.title}": ${v.body.slice(0, 80)}`, href: href(item.projectId, item._id) }, user.id);
    refresh();
  });
}

/** BUG-53: the author can fix a comment they posted. */
export async function editCommentAction(commentId: string, body: string) {
  return run(async () => {
    await connectDb();
    const user = await actor();
    const v = commentSchema.parse({ body });
    if (!Types.ObjectId.isValid(commentId)) throw new UserError("Comment not found.");
    const c = await Comment.findById(commentId);
    if (!c) throw new UserError("That comment no longer exists.");
    if (!c.authorId.equals(user.id)) throw new UserError("You can only edit your own comments.");
    await assertCanViewItem(user, await loadItem(String(c.workItemId)));
    c.body = v.body;
    c.editedAt = new Date();
    await c.save();
    refresh();
  });
}

/** BUG-53: the author (or the admin) can delete a comment. */
export async function deleteCommentAction(commentId: string) {
  return run(async () => {
    await connectDb();
    const user = await actor();
    if (!Types.ObjectId.isValid(commentId)) throw new UserError("Comment not found.");
    const c = await Comment.findById(commentId);
    if (!c) throw new UserError("That comment no longer exists.");
    if (!c.authorId.equals(user.id) && !user.isAdmin) throw new UserError("You can only delete your own comments.");
    await assertCanViewItem(user, await loadItem(String(c.workItemId)));
    await Comment.deleteOne({ _id: c._id });
    if (!c.authorId.equals(user.id)) await audit(user.id, "comment", c.id, "delete", { body: c.body }, null);
    refresh();
  });
}

export async function deleteItemAction(itemId: string) {
  return run(() => withItemPlanning(itemId, async () => {
    await connectDb();
    const admin = await adminActor();
    const item = await loadItem(itemId);
    const items = await deleteWorkItems(item.projectId, [item._id]);
    await audit(admin.id, "workItem", item.id, "delete", { title: item.title, items }, null);
    await recomputeParent(item.parentId);
    if (item.parentId && !item.isProposed && !(await WorkItem.exists({ parentId: item.parentId, isProposed: false }))) {
      await WorkItem.updateOne({ _id: item.parentId, projectId: item.projectId }, { $set: { estimateHours: 0, status: "todo", plannedStartDate: null, plannedFinishDate: null, completedAt: null } });
    }
    refresh();
  }));
}
