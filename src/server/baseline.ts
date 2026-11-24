import "server-only";
import { Types } from "mongoose";
import { Baseline, Project, WorkItem } from "./models";
import { snapshotBaseline } from "@/lib/domain/change-request";

/** PRJ-8 / CHG-3: save the plan (leaf estimates + assignees) as the next baseline version. */
export async function saveBaseline(projectId: Types.ObjectId | string, projectedFinish: string | null) {
  const p = await Project.findById(projectId);
  if (!p) return null;
  const items = await WorkItem.find({ projectId: p._id, isProposed: false }, { estimateHours: 1, assigneeId: 1, parentId: 1, plannedStartDate: 1, plannedFinishDate: 1 }).lean();
  const parents = new Set(items.filter((i) => i.parentId).map((i) => i.parentId!.toString()));
  const leaves = items
    .filter((i) => !parents.has(i._id.toString()))
    .map((i) => ({ id: i._id.toString(), estimateHours: i.estimateHours ?? 0, assigneeId: i.assigneeId?.toString() ?? null }));
  const snap = snapshotBaseline(leaves);
  const version = (p.baselineVersion ?? 0) + 1;
  const datedItems = snap.items.map((item) => {
    const source = items.find((row) => String(row._id) === item.id);
    return { ...item, plannedStartDate: source?.plannedStartDate ?? null, plannedFinishDate: source?.plannedFinishDate ?? null };
  });
  await Baseline.create({ projectId: p._id, version, startDate: p.startDate, deadline: p.deadline, items: datedItems, totalHours: snap.totalHours, projectedFinish });
  p.baselineVersion = version;
  await p.save();
  return version;
}
