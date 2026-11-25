import "server-only";
import { cache } from "react";
import { Types } from "mongoose";
import { connectDb } from "./db";
import { Leave, Project, Sprint, TimeLog, User, WorkItem } from "./models";
import { getSettings } from "./work";
import { project, type PItem, type PPerson } from "@/lib/domain/projection";
import { workDateOf } from "@/lib/domain/time";
import type { DateRange } from "@/lib/domain/capacity";
import { previewChanges, type Change } from "@/lib/domain/change-request";
import { sprintPhases } from "@/lib/domain/sprints";

const LIVE = ["planning", "active", "on_hold"];

/** Actual dev+rework hours per item (approved, closed logs). */
export async function actualHours(ids: Types.ObjectId[]) {
  if (!ids.length) return new Map<string, number>();
  const rows = await TimeLog.aggregate<{ _id: Types.ObjectId; min: number }>([
    { $match: { workItemId: { $in: ids }, kind: { $ne: "qa" }, approvalStatus: "approved", endedAt: { $ne: null } } },
    { $group: { _id: "$workItemId", min: { $sum: "$durationMin" } } },
  ]);
  return new Map(rows.map((r) => [r._id.toString(), r.min / 60]));
}

export async function calendars() {
  const users = await User.find({ isActive: true }, { name: 1, roles: 1, capacityHoursPerDay: 1, workDays: 1 }).lean();
  const leaves = await Leave.find({}).lean();
  const holidays: DateRange[] = leaves.filter((l) => !l.userId).map((l) => ({ from: l.from, to: l.to }));
  const people: (PPerson & { name: string; roles: string[] })[] = users.map((u) => ({
    id: u._id.toString(),
    name: u.name,
    roles: u.roles ?? [],
    workDays: u.workDays?.length ? u.workDays : [1, 2, 3, 4, 5],
    hoursPerDay: u.capacityHoursPerDay ?? 8,
    leaves: leaves.filter((l) => l.userId?.equals(u._id)).map((l) => ({ from: l.from, to: l.to })),
  }));
  return { people, holidays };
}

/** Inputs for the scheduler: every unfinished leaf item in live projects. */
export async function planningInput() {
  await connectDb();
  // These reads also run inside planning transactions, where operations must be sequential.
  const settings = await getSettings();
  const projects = await Project.find({ status: { $in: LIVE }, archived: false }, { startDate: 1, deadline: 1, name: 1, code: 1, status: 1 }).lean();
  const cal = await calendars();
  const all = await WorkItem.find({ projectId: { $in: projects.map((p) => p._id) }, isProposed: false }).lean();
  const sprints = await Sprint.find({ projectId: { $in: projects.map((p) => p._id) } }).lean();
  const devDeadlines = new Map(sprints.map((s) => [String(s._id), sprintPhases(s.workingDates, s).devEnd ?? undefined]));
  const parentIds = new Set(all.filter((i) => i.parentId).map((i) => i.parentId!.toString()));
  const childrenOf = (id: string) => all.filter((i) => i.parentId?.toString() === id).map((i) => i._id.toString());
  const leaves = all.filter((i) => !parentIds.has(i._id.toString()));
  const actual = await actualHours(leaves.map((l) => l._id));
  const { people, holidays } = cal;

  const items: PItem[] = leaves.map((i) => ({
    id: i._id.toString(),
    projectId: i.projectId.toString(),
    assigneeId: i.assigneeId?.toString() ?? null,
    estimateHours: i.estimateHours ?? 0,
    actualHours: actual.get(i._id.toString()) ?? 0,
    status: i.status,
    priority: i.priority as PItem["priority"],
    queueOrder: i.queueOrder ?? 0,
    createdAt: (i.createdAt as Date).toISOString(),
    plannedStartDate: i.plannedStartDate,
    plannedFinishDate: i.plannedFinishDate,
    developmentDeadline: devDeadlines.get(String(i.sprintId)),
    // A "blocked by" a parent task means: wait for all of its subtasks.
    blockedByItemIds: (i.blockedByItemIds ?? []).flatMap((b: Types.ObjectId) => (parentIds.has(b.toString()) ? childrenOf(b.toString()) : [b.toString()])),
  }));
  return {
    settings,
    today: workDateOf(new Date(), settings.timezone),
    items,
    people,
    holidays,
    projects: projects.map((p) => ({
      id: p._id.toString(),
      name: p.name,
      code: p.code,
      startDate: workDateOf(p.startDate, "UTC"),
      deadline: workDateOf(p.deadline, "UTC"),
    })),
    allItems: all,
  };
}

/** §5.10, recalculated on every read so it always reflects the latest change. */
export const getProjection = cache(async () => {
  const input = await planningInput();
  const r = project({
    items: input.items,
    people: input.people,
    projects: input.projects,
    today: input.today,
    holidays: input.holidays,
    overRemainderPct: input.settings.overEstimateRemainderPct,
    bufferDays: input.settings.deadlineBufferDays,
  });
  return { ...r, input };
});

/** What a set of scope changes does to a project's plan (used by change requests and dependency conversion). */
export async function previewProjectChanges(projectId: string, changes: Change[]) {
  const input = await planningInput();
  return previewChanges({
    items: input.items,
    people: input.people,
    projects: input.projects,
    today: input.today,
    holidays: input.holidays,
    overRemainderPct: input.settings.overEstimateRemainderPct,
    bufferDays: input.settings.deadlineBufferDays,
    projectId,
    changes,
  });
}
