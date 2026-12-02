"use server";
import { deferPlanningEffect, withProjectPlanning } from "@/server/planning-transaction";
import { purgeProjectApiFailures } from "@/server/api-failures/store";
import { revalidatePath } from "next/cache";
import { connectDb } from "@/server/db";
import { adminActor, UserError } from "@/server/auth";
import { run } from "@/server/action";
import { audit, notify } from "@/server/audit";
import { Baseline, ChangeRequest, Dependency, Issue, Notification, Project, Sprint, Submission, TimeLog, User, WorkItem } from "@/server/models";
import { Types } from "mongoose";
import { deleteWorkItems } from "@/server/deletion";
import { FINISHED } from "@/lib/domain/workflow";
import { saveBaseline } from "@/server/baseline";
import { getProjection } from "@/server/planning";
import { notifyWaitingQa, pauseProjectTimers } from "@/server/work";
import { dateChangeSchema, projectEditSchema, projectSchema } from "@/lib/validation";
import type { z } from "zod";
import { assertProjectSprintBounds } from "@/server/sprints";

const day = (d: string) => new Date(`${d}T00:00:00Z`);

export async function deleteProjectAction(id: string) {
  return run(async () => {
    if (!Types.ObjectId.isValid(id)) throw new UserError("Project not found.");
    return withProjectPlanning(id, async () => {
      await connectDb();
      const admin = await adminActor();
      const project = await Project.findById(id).lean();
      if (!project) throw new UserError("Project not found.");
      const work = await WorkItem.find({ projectId: id }, { _id: 1 }).lean();
      const items = await deleteWorkItems(id, work.map((item) => item._id));
      // Also clear older project-scoped records whose task was already removed.
      for (const model of [TimeLog, Submission, Issue, Dependency, ChangeRequest, Baseline, Sprint]) await model.deleteMany({ projectId: id });
      await Notification.deleteMany({ href: { $regex: `^/projects/${id}(?:[/?#]|$)` } });
      await Project.deleteOne({ _id: id });
      // API failures live outside the planning transaction; purge them once the deletion has committed.
      if (!deferPlanningEffect(() => purgeProjectApiFailures(id))) {
        // Purging now would run before the deletion commits; refuse rather than skip the cleanup.
        throw new Error("Project deletion must run inside a planning transaction.");
      }
      await audit(admin.id, "project", id, "delete", { ...project, items }, null);
      revalidatePath("/", "layout");
    });
  });
}

export async function createProjectAction(input: z.input<typeof projectSchema>) {
  return run(async () => {
    await connectDb();
    const admin = await adminActor();
    const v = projectSchema.parse(input);
    if (await Project.exists({ code: v.code })) throw new UserError(`The code ${v.code} is already used.`);
    const p = await Project.create({ ...v, startDate: day(v.startDate), deadline: day(v.deadline), requestedBy: v.requestedBy ?? admin.name, requestedAt: v.requestedAt ? new Date(v.requestedAt) : new Date() });
    await audit(admin.id, "project", p.id, "create", null, v);
    if (v.status === "active") await saveBaseline(p._id, null);
    await notify(v.memberIds, { type: "added_to_project", text: `You were added to ${v.name}`, href: `/projects/${p.id}` }, admin.id);
    revalidatePath("/", "layout");
    return { id: p.id as string };
  });
}

export async function updateProjectAction(id: string, input: z.input<typeof projectEditSchema>) {
  return run(() => withProjectPlanning(id, async () => {
    await connectDb();
    const admin = await adminActor();
    const v = projectEditSchema.parse(input);
    const p = await Project.findById(id);
    if (!p) throw new UserError("Project not found.");
    const before = { name: p.name, status: p.status, priority: p.priority, memberIds: p.memberIds.map(String) };
    const added = v.memberIds.filter((m) => !before.memberIds.includes(m));
    // BUG-06: don't silently drop someone who still has open work here.
    const removed = before.memberIds.filter((m: string) => !v.memberIds.includes(m));
    if (removed.length) {
      const open = await WorkItem.find({ projectId: p._id, assigneeId: { $in: removed }, status: { $nin: FINISHED }, isProposed: false }, { assigneeId: 1 }).lean();
      if (open.length) {
        const people = await User.find({ _id: { $in: [...new Set(open.map((o) => String(o.assigneeId)))] } }, { name: 1 }).lean();
        const who = people.map((u) => `${u.name} (${open.filter((o) => String(o.assigneeId) === u._id.toString()).length})`).join(", ");
        throw new UserError(`Reassign their open items first — ${who} still ${people.length === 1 ? "has" : "have"} unfinished work on this project.`);
      }
    }
    Object.assign(p, v);
    if (before.status === "active" && v.status !== "active") await pauseProjectTimers(p._id, admin.id);
    await p.save();
    await audit(admin.id, "project", id, "update", before, v);
    if (v.status === "active" && !p.baselineVersion) {
      const proj = await getProjection();
      await saveBaseline(p._id, proj.projects[id]?.finish ?? null);
    }
    await notify(added, { type: "added_to_project", text: `You were added to ${p.name}`, href: `/projects/${id}` }, admin.id);
    await notifyWaitingQa(p._id, added);
    revalidatePath("/", "layout");
  }));
}

/** PRJ-3: admin-only date change with history and member notification. */
export async function changeProjectDateAction(id: string, input: z.input<typeof dateChangeSchema>) {
  return run(() => withProjectPlanning(id, async () => {
    await connectDb();
    const admin = await adminActor();
    const v = dateChangeSchema.parse(input);
    const p = await Project.findById(id);
    if (!p) throw new UserError("Project not found.");
    const to = day(v.to);
    const start = v.field === "startDate" ? to : p.startDate;
    const deadline = v.field === "deadline" ? to : p.deadline;
    if (deadline < start) throw new UserError(v.field === "startDate" ? "The start must be on or before the deadline." : "The deadline must be on or after the start date.");
    await assertProjectSprintBounds(id, start, deadline);
    const from = p[v.field];
    p.dateHistory.push({ field: v.field, from, to, reason: v.reason, by: admin.id, at: new Date() });
    p[v.field] = to;
    // BUG-69: a new deadline deserves its own reminder; dedupe applies per deadline, not per project.
    if (v.field === "deadline" && from?.getTime() !== to.getTime()) p.deadlineNotified = false;
    await p.save();
    await audit(admin.id, "project", id, "date_change", { [v.field]: from }, { [v.field]: to, reason: v.reason });
    const label = v.field === "deadline" ? "deadline" : "start date";
    await notify(p.memberIds.map(String), { type: "project_dates", text: `${p.name}: ${label} changed to ${v.to} (${v.reason})`, href: `/projects/${id}` }, admin.id);
    revalidatePath("/", "layout");
  }));
}
