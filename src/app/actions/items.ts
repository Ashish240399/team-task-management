"use server";
import { revalidatePath } from "next/cache";
import { Types } from "mongoose";
import { connectDb } from "@/server/db";
import { actor, adminActor, UserError } from "@/server/auth";
import { run } from "@/server/action";
import { activity, audit, notify } from "@/server/audit";
import { Comment, Dependency, Project, TimeLog, User, WorkItem } from "@/server/models";
import { assertCanView, loadItem, recomputeParent } from "@/server/work";
import { commentSchema, itemSchema, proposeSchema } from "@/lib/validation";
import { extractMentions } from "@/lib/domain/mentions";
import { defaultOrigin, resolveOrigin } from "@/lib/domain/origin";
import { remainderAfterFirstSubtask } from "@/lib/domain/subtasks";
import type { z } from "zod";

type ItemInput = z.input<typeof itemSchema>;
const refresh = () => revalidatePath("/", "layout");
const href = (projectId: unknown, id: unknown) => `/projects/${projectId}?item=${id}`;

async function assertMember(projectId: string | Types.ObjectId, userId: string) {
  const p = await Project.findById(projectId, { memberIds: 1 }).lean();
  if (!p) throw new UserError("Project not found.");
  if (!(p.memberIds ?? []).some((m: Types.ObjectId) => m.equals(userId))) throw new UserError("Add this person to the project first.");
  return p;
}

export async function createItemAction(projectId: string, parentId: string | null, input: ItemInput) {
  return run(async () => {
    await connectDb();
    const admin = await adminActor();
    const v = itemSchema.parse(input);
    await assertMember(projectId, v.assigneeId);
    // Late work is tracked per task: new tasks on an Active project go through a Change Request.
    // Subtasks are just how a task is broken down, so they can be added directly.
    if (!parentId && (await Project.findById(projectId, { status: 1 }).lean())?.status === "active") {
      throw new UserError("This project is Active — add new tasks through a Change Request so late work is tracked.");
    }
    let parent: Awaited<ReturnType<typeof loadItem>> | null = null;
    let firstSplit = false;
    if (parentId) {
      parent = await loadItem(parentId);
      if (parent.parentId) throw new UserError("Subtasks can't have their own subtasks.");
      firstSplit = !(await WorkItem.exists({ parentId: parent._id }));
      const logged = await TimeLog.exists({ workItemId: parent._id });
      if (logged && firstSplit) {
        throw new UserError("Time is already logged on this task, so it can't be split into subtasks.");
      }
    }
    // Who asked and when (tasks only — subtasks take their task's).
    const { origin, requestedBy, requestedAt, ...fields } = v;
    const status = (await Project.findById(projectId, { status: 1 }).lean())?.status ?? "planning";
    const request = parentId
      ? {}
      : { origin: origin ?? defaultOrigin(status), requestedBy: requestedBy ?? admin.name, requestedAt: requestedAt ? new Date(requestedAt) : new Date() };
    const item = await WorkItem.create({ ...fields, ...request, projectId, parentId, type: parentId ? "subtask" : "task" });
    await activity(item.id, admin.id, `created this ${item.type} (est ${v.estimateHours} h)`);
    await audit(admin.id, "workItem", item.id, "create", null, v);
    await notify([v.assigneeId], { type: "assigned", text: `You were assigned "${item.title}" (${v.estimateHours} h)`, href: href(projectId, item._id) }, admin.id);
    // BUG-02: the task's estimate becomes the sum of its subtasks. Keep the approved scope the first
    // subtask doesn't cover as a "Remaining" subtask instead of silently dropping it.
    const remainderHours = parent && firstSplit ? remainderAfterFirstSubtask(parent.estimateHours ?? 0, v.estimateHours) : 0;
    if (parent && remainderHours > 0) {
      const rest = await WorkItem.create({
        title: `Remaining work — ${parent.title}`.slice(0, 200),
        description: `Unallocated part of the task's ${parent.estimateHours} h estimate. Split it further or adjust it.`,
        priority: parent.priority,
        assigneeId: parent.assigneeId ?? v.assigneeId,
        estimateHours: remainderHours,
        qaRequired: parent.qaRequired,
        projectId,
        parentId,
        type: "subtask",
      });
      await activity(rest.id, admin.id, `created to keep ${remainderHours} h of the task's estimate`);
      await audit(admin.id, "workItem", rest.id, "create", null, { remainderOf: parent.id, estimateHours: remainderHours });
    }
    await recomputeParent(item.parentId);
    refresh();
    return { id: item.id as string, remainderHours };
  });
}

export async function updateItemAction(itemId: string, input: ItemInput) {
  return run(async () => {
    await connectDb();
    const admin = await adminActor();
    const v = itemSchema.parse(input);
    const item = await loadItem(itemId);
    await assertMember(item.projectId, v.assigneeId);
    const before = { title: item.title, assigneeId: item.assigneeId?.toString(), estimateHours: item.estimateHours, priority: item.priority, qaRequired: item.qaRequired };
    const project = await Project.findById(item.projectId, { status: 1 }).lean();
    if (project?.status === "active" && before.estimateHours !== v.estimateHours && !item.isProposed && !item.parentId) {
      throw new UserError("This project is Active — change a task's estimate through a Change Request (subtasks can be edited directly).");
    }
    const reassigned = before.assigneeId !== v.assigneeId;
    const prevReq = resolveOrigin(item, admin.name);
    const { origin, requestedBy, requestedAt, ...fields } = v;
    Object.assign(item, fields);
    if (!item.parentId && origin) Object.assign(item, { origin, requestedBy, requestedAt: requestedAt ? new Date(requestedAt) : item.requestedAt });
    if (!item.parentId && v.origin && (v.origin !== prevReq.origin || v.requestedBy !== prevReq.requestedBy)) {
      await activity(item.id, admin.id, `marked as ${v.origin === "original" ? "original scope" : v.origin === "late_missed" ? "late — missed" : "late — requested"} by ${v.requestedBy ?? prevReq.requestedBy}`);
    }
    await item.save();
    if (reassigned) {
      const u = await User.findById(v.assigneeId, { name: 1 }).lean();
      await activity(item.id, admin.id, `reassigned to ${u?.name}`);
      await notify([v.assigneeId], { type: "assigned", text: `You were assigned "${item.title}"`, href: href(item.projectId, item._id) }, admin.id);
    }
    if (before.estimateHours !== v.estimateHours) await activity(item.id, admin.id, `changed estimate ${before.estimateHours} h → ${v.estimateHours} h`);
    await audit(admin.id, "workItem", item.id, "update", before, v);
    refresh();
  });
}

export async function proposeSubtaskAction(parentId: string, input: z.input<typeof proposeSchema>) {
  return run(async () => {
    await connectDb();
    const user = await actor();
    const v = proposeSchema.parse(input);
    const parent = await loadItem(parentId);
    if (parent.parentId) throw new UserError("Subtasks can't have their own subtasks.");
    if (!parent.assigneeId?.equals(user.id)) throw new UserError("You can only propose subtasks under your own task.");
    const item = await WorkItem.create({ ...v, projectId: parent.projectId, parentId, type: "subtask", assigneeId: user.id, isProposed: true, proposedBy: user.id, priority: parent.priority });
    await activity(parent.id, user.id, `proposed a subtask "${v.title}"`);
    const admins = await User.find({ roles: "admin", isActive: true }, { _id: 1 }).lean();
    await notify(admins.map((a) => a._id.toString()), { type: "proposed_subtask", text: `${user.name} proposed a subtask: "${v.title}"`, href: href(parent.projectId, item._id) });
    refresh();
  });
}

export async function approveProposalAction(itemId: string, estimateHours: number, approve: boolean, note?: string) {
  return run(async () => {
    await connectDb();
    const admin = await adminActor();
    const item = await loadItem(itemId);
    if (!item.isProposed) throw new UserError("This subtask was already handled.");
    if (!approve) {
      // BUG-46: the person hears why.
      if (!note?.trim()) throw new UserError("Say why you're rejecting it — the person will see this.");
      await WorkItem.deleteOne({ _id: item._id });
      await notify([item.proposedBy?.toString()], { type: "proposal_rejected", text: `Your proposed subtask "${item.title}" was not approved: ${note.trim()}` });
      await audit(admin.id, "workItem", item.id, "reject_proposal", { title: item.title }, { reason: note.trim() });
      refresh();
      return;
    }
    if (!(estimateHours > 0) || !Number.isInteger(estimateHours * 4)) throw new UserError("Set an estimate in 0.25 h steps.");
    item.isProposed = false;
    item.estimateHours = estimateHours;
    await item.save();
    await activity(item.id, admin.id, `approved this subtask (est ${estimateHours} h)`);
    await notify([item.assigneeId?.toString()], { type: "proposal_approved", text: `Your subtask "${item.title}" was approved (${estimateHours} h).`, href: href(item.projectId, item._id) }, admin.id);
    await recomputeParent(item.parentId);
    refresh();
  });
}

export async function addCommentAction(itemId: string, body: string) {
  return run(async () => {
    await connectDb();
    const user = await actor();
    const v = commentSchema.parse({ body });
    const item = await loadItem(itemId);
    const project = await assertCanView(user, item.projectId);
    const members = await User.find({ $or: [{ _id: { $in: project.memberIds ?? [] } }, { roles: "admin" }] }, { username: 1 }).lean();
    const mentions = extractMentions(v.body, members.map((m) => ({ id: m._id.toString(), username: m.username })));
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
    await Comment.deleteOne({ _id: c._id });
    if (!c.authorId.equals(user.id)) await audit(user.id, "comment", c.id, "delete", { body: c.body }, null);
    refresh();
  });
}

export async function deleteItemAction(itemId: string) {
  return run(async () => {
    await connectDb();
    const admin = await adminActor();
    const item = await loadItem(itemId);
    if (!item.parentId && (await Project.findById(item.projectId, { status: 1 }).lean())?.status === "active") {
      throw new UserError("This project is Active — remove tasks through a Change Request.");
    }
    const ids = [item._id, ...(await WorkItem.find({ parentId: item._id }, { _id: 1 }).lean()).map((k) => k._id)];
    if (await TimeLog.exists({ workItemId: { $in: ids } })) throw new UserError("Time has been logged on this item, so it can't be deleted.");
    await WorkItem.deleteMany({ _id: { $in: ids } });
    await Dependency.deleteMany({ workItemId: { $in: ids } });
    await audit(admin.id, "workItem", item.id, "delete", { title: item.title });
    await recomputeParent(item.parentId);
    refresh();
  });
}
