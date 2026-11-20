import "server-only";
import { Types } from "mongoose";
import { Baseline, Project, WorkItem } from "./models";
import { snapshotBaseline } from "@/lib/domain/change-request";

/** PRJ-8 / CHG-3: save the plan (leaf estimates + assignees) as the next baseline version. */
export async function saveBaseline(projectId: Types.ObjectId | string, projectedFinish: string | null) {
  const p = await Project.findById(projectId);
  if (!p) return null;
  const items = await WorkItem.find({ projectId: p._id, isProposed: false }, { estimateHours: 1, assigneeId: 1, parentId: 1 }).lean();
  const parents = new Set(items.filter((i) => i.parentId).map((i) => i.parentId!.toString()));
  const leaves = items
    .filter((i) => !parents.has(i._id.toString()))
    .map((i) => ({ id: i._id.toString(), estimateHours: i.estimateHours ?? 0, assigneeId: i.assigneeId?.toString() ?? null }));
  const snap = snapshotBaseline(leaves);
  const version = (p.baselineVersion ?? 0) + 1;
  await Baseline.create({ projectId: p._id, version, startDate: p.startDate, deadline: p.deadline, items: snap.items, totalHours: snap.totalHours, projectedFinish });
  p.baselineVersion = version;
  await p.save();
  return version;
}
