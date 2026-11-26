"use server";
import { withProjectPlanning } from "@/server/planning-transaction";
import { revalidatePath } from "next/cache";
import { Types } from "mongoose";
import { connectDb } from "@/server/db";
import { adminActor, UserError } from "@/server/auth";
import { run } from "@/server/action";
import { activity, audit, notify } from "@/server/audit";
import { ChangeRequest, Project, TimeLog, User, WorkItem } from "@/server/models";
import { previewProjectChanges as preview } from "@/server/planning";
import { saveBaseline } from "@/server/baseline";
import { recomputeParent, loadItem } from "@/server/work";
import { type Change } from "@/lib/domain/change-request";
import { blockedByError } from "@/lib/domain/blocking";
import { changeRequestSchema } from "@/lib/validation";
import type { z } from "zod";
import { validateItemSchedule } from "@/server/sprints";

const refresh = () => revalidatePath("/", "layout");

export async function previewChangeRequestAction(projectId: string, changes: Change[]) {
  return run(async () => {
    await connectDb();
    await adminActor();
    for (const change of changes) if (change.kind === "add") await validateItemSchedule(projectId, change);
    const p = await preview(projectId, changes);
    const users = await User.find({ _id: { $in: p.workload.map((w) => w.personId) } }, { name: 1 }).lean();
    return { ...p, workload: p.workload.map((w) => ({ ...w, name: users.find((u) => u._id.toString() === w.personId)?.name ?? "" })) };
  });
}

/** CHG-1..5: apply a grouped scope change, save a new baseline, notify affected people. */
export async function applyChangeRequestAction(projectId: string, input: z.input<typeof changeRequestSchema>) {
  return run(() => withProjectPlanning(projectId, async () => {
    await connectDb();
    const admin = await adminActor();
    const v = changeRequestSchema.parse(input);
    const project = await Project.findById(projectId);
    if (!project) throw new UserError("Project not found.");
    if (project.status !== "active") throw new UserError("Change requests are for Active projects. Edit the plan directly while it's in Planning.");
    const memberIds = project.memberIds.map(String);

    for (const c of v.changes) {
      if (c.kind === "add") await validateItemSchedule(projectId, c);
      if (c.kind === "add" && c.assigneeId && !memberIds.includes(c.assigneeId)) throw new UserError(`Add the assignee of “${c.title}” to the project first.`);
      if (c.kind !== "add") {
        const it = await WorkItem.findOne({ _id: c.itemId, projectId });
        if (!it) throw new UserError("One of the items in this change no longer exists.");
        if (it.parentId) throw new UserError(`“${it.title}” is a subtask — change it directly from its task, no change request needed.`);
        if (c.kind === "reestimate" && (await WorkItem.exists({ parentId: it._id, isProposed: false }))) {
          throw new UserError(`“${it.title}” gets its hours from its subtasks — edit the subtasks instead.`);
        }
        if (c.kind === "reestimate") await validateItemSchedule(projectId, { sprintId: String(it.sprintId), assigneeId: it.assigneeId?.toString(), estimateHours: c.estimateHours, plannedStartDate: it.plannedStartDate, plannedFinishDate: it.plannedFinishDate });
        if (c.kind === "remove") {
          const ids = [it._id, ...(await WorkItem.find({ parentId: it._id }, { _id: 1 }).lean()).map((k) => k._id)];
          if (await TimeLog.exists({ workItemId: { $in: ids } })) throw new UserError(`“${it.title}” has logged time — re-estimate it instead of removing it.`);
        }
      }
    }

    const pv = await preview(projectId, v.changes);
    const from = project.baselineVersion ?? 0;
    const requestedAt = new Date(v.requestedAt);
    const cr = await ChangeRequest.create({ projectId, title: v.title, reason: v.reason, changes: v.changes, appliedBy: admin.id, origin: v.origin, requestedBy: v.requestedBy, requestedAt, baselineFrom: from, finishBefore: pv.before.finish, finishAfter: pv.after.finish, hoursBefore: pv.before.totalHours, hoursAfter: pv.after.totalHours });

    const affected = new Set<string>();
    for (const c of v.changes) {
      if (c.kind === "add") {
        const item = await WorkItem.create({ projectId, sprintId: c.sprintId, plannedStartDate: c.plannedStartDate, plannedFinishDate: c.plannedFinishDate, parentId: null, type: "task", title: c.title, description: c.description ?? "", assigneeId: c.assigneeId, estimateHours: c.estimateHours, priority: c.priority, addedViaCrId: cr._id, tags: ["Added mid-project"], origin: v.origin, requestedBy: v.requestedBy, requestedAt });
        await activity(item.id, admin.id, `added via change request “${v.title}” (est ${c.estimateHours} h)`);
        await recomputeParent(item.parentId);
        if (c.assigneeId) affected.add(c.assigneeId);
      } else if (c.kind === "remove") {
        const it = await loadItem(c.itemId);
        if (it.assigneeId) affected.add(it.assigneeId.toString());
        await WorkItem.deleteMany({ $or: [{ _id: it._id }, { parentId: it._id }] });
        await recomputeParent(it.parentId);
      } else {
        const it = await loadItem(c.itemId);
        await activity(it.id, admin.id, `re-estimated ${it.estimateHours} h → ${c.estimateHours} h via “${v.title}”`);
        it.estimateHours = c.estimateHours;
        await it.save();
        if (it.assigneeId) affected.add(it.assigneeId.toString());
      }
    }
    const to = await saveBaseline(projectId, pv.after.finish);
    cr.baselineTo = to ?? from;
    await cr.save();
    await audit(admin.id, "changeRequest", cr.id, "apply", { finish: pv.before.finish, hours: pv.before.totalHours }, { finish: pv.after.finish, hours: pv.after.totalHours, title: v.title });
    await notify([...affected], { type: "scope_change", text: `${project.name}: scope changed — “${v.title}” (requested by ${v.requestedBy}). Check your assignments.`, href: `/projects/${projectId}` }, admin.id);
    refresh();
    return { baseline: to };
  }));
}

/** §5.10.8: drag to reorder a person's queue. */
export async function reorderQueueAction(orderedItemIds: string[]) {
  return run(async () => {
    await connectDb();
    const admin = await adminActor();
    await WorkItem.bulkWrite(orderedItemIds.map((id, i) => ({ updateOne: { filter: { _id: new Types.ObjectId(id) }, update: { queueOrder: i + 1 } } })));
    await audit(admin.id, "queue", null, "reorder", null, { orderedItemIds });
    refresh();
  });
}

/** TSK-6: "Task A can't start until Task B is Done". */
export async function setBlockedByAction(itemId: string, blockerIds: string[]) {
  return run(async () => {
    await connectDb();
    const admin = await adminActor();
    const item = await loadItem(itemId);
    const blockers = await WorkItem.find({ _id: { $in: blockerIds }, projectId: item.projectId }, { title: 1 }).lean();
    const all = await WorkItem.find({ projectId: item.projectId }, { parentId: 1, blockedByItemIds: 1 }).lean();
    const err = blockedByError(
      item.id,
      blockers.map((b) => b._id.toString()),
      all.map((x) => ({ id: x._id.toString(), parentId: x.parentId?.toString() ?? null, blockedBy: (x.blockedByItemIds ?? []).map(String) })),
    );
    if (err) throw new UserError(err);
    item.blockedByItemIds = blockers.map((b) => b._id);
    await item.save();
    await activity(item.id, admin.id, blockers.length ? `set “blocked by” ${blockers.map((b) => `“${b.title}”`).join(", ")}` : "cleared “blocked by”");
    refresh();
  });
}
