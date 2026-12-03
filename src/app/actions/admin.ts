"use server";
import { withDependencyPlanning } from "@/server/planning-transaction";
import { revalidatePath } from "next/cache";
import { connectDb } from "@/server/db";
import { actor, adminActor, UserError } from "@/server/auth";
import { run } from "@/server/action";
import { activity, audit, notify } from "@/server/audit";
import { ChangeRequest, Dependency, Leave, Project, PushSubscription, Settings, Submission, User, WorkItem } from "@/server/models";
import { loadItem } from "@/server/work";
import { previewProjectChanges } from "@/server/planning";
import { saveBaseline } from "@/server/baseline";
import { parseCommitLink } from "@/lib/domain/commits";
import { leaveSchema, settingsSchema } from "@/lib/validation";
import { dayRangeLabel } from "@/lib/format";
import type { z } from "zod";
import { validateItemSchedule } from "@/server/sprints";
import type { DevelopmentRange } from "@/lib/domain/sprints";

const refresh = () => revalidatePath("/", "layout");

export async function addLeaveAction(input: z.input<typeof leaveSchema>) {
  return run(async () => {
    await connectDb();
    const admin = await adminActor();
    const v = leaveSchema.parse(input);
    // BUG-61: no overlapping leave for the same person (or overlapping company holidays).
    const clash = await Leave.findOne({ userId: v.userId ?? null, from: { $lte: v.to }, to: { $gte: v.from } }).lean();
    if (clash) throw new UserError(`That overlaps ${v.userId ? "leave" : "a holiday"} already set for ${dayRangeLabel(clash.from, clash.to)}.`);
    const l = await Leave.create(v);
    await audit(admin.id, v.userId ? "leave" : "holiday", l.id, "create", null, v);
    if (v.userId) await notify([v.userId], { type: "leave", text: `Leave added: ${dayRangeLabel(v.from, v.to)}${v.note ? ` (${v.note})` : ""}` }, admin.id);
    refresh();
  });
}

export async function deleteLeaveAction(id: string) {
  return run(async () => {
    await connectDb();
    const admin = await adminActor();
    const l = await Leave.findByIdAndDelete(id).lean();
    await audit(admin.id, "leave", id, "delete", l);
    // BUG-47: tell the person their leave is gone, so they know they're expected at work.
    if (l?.userId) await notify([l.userId.toString()], { type: "leave", text: `Leave removed: ${dayRangeLabel(l.from, l.to)} — you're expected at work on ${l.to !== l.from ? "these days" : "this day"}.` }, admin.id);
    refresh();
  });
}

export async function updateSettingsAction(input: z.input<typeof settingsSchema>) {
  return run(async () => {
    await connectDb();
    const admin = await adminActor();
    const v = settingsSchema.parse(input);
    const before = await Settings.findOneAndUpdate({ key: "global" }, { $set: v }, { upsert: true }).lean();
    await audit(admin.id, "settings", null, "update", before, v);
    refresh();
  });
}

export async function setWorkDaysAction(userId: string, workDays: number[]) {
  return run(async () => {
    await connectDb();
    const admin = await adminActor();
    if (!workDays.length || workDays.some((d) => d < 0 || d > 6)) throw new UserError("Pick at least one working day.");
    await User.updateOne({ _id: userId }, { workDays });
    await audit(admin.id, "user", userId, "work_days", null, { workDays });
    refresh();
  });
}

/** DEP-6: the request is real work → a task for the provider, in one click. */
export async function convertDependencyAction(depId: string, input: { title: string; estimateHours: number; sprintId?: string } & DevelopmentRange) {
  return run(() => withDependencyPlanning(depId, async () => {
    await connectDb();
    const admin = await adminActor();
    const dep = await Dependency.findById(depId);
    if (!dep) throw new UserError("That dependency no longer exists.");
    if (!dep.providerId) throw new UserError("Only a project teammate can be assigned a dependency task.");
    if (dep.providerItemId) throw new UserError("This dependency already has a task.");
    if (!input.title.trim()) throw new UserError("Give the task a title.");
    if (!(input.estimateHours > 0) || !Number.isInteger(input.estimateHours * 4)) throw new UserError("Set an estimate in 0.25 h steps.");
    const requesterItem = await loadItem(dep.workItemId.toString());
    const schedule = await validateItemSchedule(dep.projectId, { ...input, assigneeId: String(dep.providerId) });
    // BUG-57: on an Active project new work goes through a change request (recorded, baselined, previewed).
    const project = await Project.findById(dep.projectId, { status: 1, name: 1, baselineVersion: 1 });
    const requester = await User.findById(dep.requesterId, { name: 1 }).lean();
    let crId: unknown = null;
    if (project?.status === "active") {
      const change = { kind: "add" as const, tempId: "dep", title: input.title.trim(), assigneeId: dep.providerId.toString(), estimateHours: input.estimateHours, priority: requesterItem.priority, ...schedule };
      const pv = await previewProjectChanges(dep.projectId.toString(), [change]);
      const cr = await ChangeRequest.create({
        projectId: dep.projectId,
        title: `Dependency → task: ${input.title.trim()}`.slice(0, 200),
        reason: `Raised by ${requester?.name ?? "a teammate"} on “${requesterItem.title}”: ${dep.description}`,
        changes: [change],
        appliedBy: admin.id,
        origin: "late_missed",
        requestedBy: requester?.name ?? admin.name,
        requestedAt: dep.createdAt ?? new Date(),
        baselineFrom: project.baselineVersion ?? 0,
        finishBefore: pv.before.finish,
        finishAfter: pv.after.finish,
        hoursBefore: pv.before.totalHours,
        hoursAfter: pv.after.totalHours,
      });
      crId = cr._id;
    }
    const task = await WorkItem.create({
      ...schedule,
      projectId: dep.projectId,
      title: input.title.trim(),
      description: `From a dependency raised on “${requesterItem.title}”: ${dep.description}`,
      assigneeId: dep.providerId,
      estimateHours: input.estimateHours,
      priority: requesterItem.priority,
      fromDependencyId: dep._id,
      tags: ["From dependency"],
      origin: "late_missed",
      requestedBy: requester?.name ?? admin.name,
      requestedAt: dep.createdAt ?? new Date(),
      blockedByItemIds: [],
      ...(crId ? { addedViaCrId: crId } : {}),
    });
    if (crId) {
      const pv = await previewProjectChanges(dep.projectId.toString(), []);
      const to = await saveBaseline(dep.projectId, pv.before.finish);
      await ChangeRequest.updateOne({ _id: crId }, { baselineTo: to ?? project?.baselineVersion ?? 0 });
      await audit(admin.id, "changeRequest", String(crId), "apply", null, { title: `Dependency → task: ${input.title.trim()}`, hours: input.estimateHours });
    }
    requesterItem.blockedByItemIds = [...(requesterItem.blockedByItemIds ?? []), task._id];
    await requesterItem.save();
    dep.providerItemId = task._id;
    await dep.save();
    await activity(task.id, admin.id, `created from a dependency (est ${input.estimateHours} h)`);
    await audit(admin.id, "dependency", depId, "convert_to_task", null, { taskId: task.id });
    await notify([dep.providerId.toString()], { type: "assigned", text: `You were assigned “${task.title}” (${input.estimateHours} h) — from a dependency.`, href: `/items/${task.id}` }, admin.id);
    refresh();
    return { id: task.id as string };
  }));
}

/** SUB-8: only the admin can fix a wrongly pasted commit link; the fix is audited. */
export async function fixCommitLinkAction(submissionId: string, commitIndex: number, url: string) {
  return run(async () => {
    await connectDb();
    const admin = await adminActor();
    const parsed = parseCommitLink(url);
    if (!parsed.ok) throw new UserError(parsed.error);
    const sub = await Submission.findById(submissionId);
    const c = sub?.commits[commitIndex];
    if (!sub || !c) throw new UserError("That commit no longer exists.");
    const before = { url: c.url, commitId: c.commitId, repo: c.repo };
    Object.assign(c, { url: parsed.value.url, provider: parsed.value.provider, repo: parsed.value.repo, commitId: parsed.value.commitId });
    await sub.save();
    await audit(admin.id, "submission", submissionId, "fix_commit_link", before, parsed.value);
    await activity(sub.workItemId.toString(), admin.id, `fixed a commit link on submission #${sub.number}`);
    refresh();
  });
}

// ── push subscriptions (NTF-3) ─────────────────────────
export async function savePushSubscriptionAction(sub: { endpoint: string; keys: { p256dh: string; auth: string } }) {
  return run(async () => {
    await connectDb();
    const user = await actor();
    if (!sub?.endpoint?.startsWith("https://")) throw new UserError("Invalid subscription.");
    await PushSubscription.updateOne({ endpoint: sub.endpoint }, { userId: user.id, endpoint: sub.endpoint, keys: sub.keys }, { upsert: true });
  });
}

export async function deletePushSubscriptionAction(endpoint: string) {
  return run(async () => {
    await connectDb();
    const user = await actor();
    await PushSubscription.deleteOne({ endpoint, userId: user.id });
  });
}
