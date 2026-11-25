import "server-only";
import type { Types } from "mongoose";
import { Activity, Comment, Dependency, Issue, Notification, Submission, TimeCorrection, TimeLog, WorkItem } from "./models";

/** Caller holds the project planning lock and transaction. Return a snapshot for the audit. */
export async function deleteWorkItems(projectId: string | Types.ObjectId, itemIds: Types.ObjectId[]) {
  if (!itemIds.length) return [];
  const items = await WorkItem.find({ projectId, $or: [{ _id: { $in: itemIds } }, { parentId: { $in: itemIds } }] }).lean();
  if (!items.length) return [];
  const ids = { $in: items.map((item) => item._id) };
  const dependencies = await Dependency.find({ projectId, workItemId: ids }, { _id: 1 }).lean();
  // Clear links on surviving work before removing the referenced records.
  await WorkItem.updateMany({ projectId, blockedByItemIds: ids }, { $pull: { blockedByItemIds: ids } });
  await WorkItem.updateMany({ projectId, fromDependencyId: { $in: dependencies.map((dep) => dep._id) } }, { $set: { fromDependencyId: null } });
  await Dependency.updateMany({ projectId, providerItemId: ids }, { $set: { providerItemId: null } });
  await Dependency.deleteMany({ projectId, workItemId: ids });
  // Sequential writes share the caller's MongoDB transaction, including active timers.
  for (const model of [TimeLog, Submission, Issue, Comment, Activity, TimeCorrection]) {
    await model.deleteMany({ workItemId: ids });
  }
  await Notification.deleteMany({ href: { $in: items.flatMap((item) => [`/items/${item._id}`, `/items/${item._id}?tab=issues`, `/projects/${projectId}?item=${item._id}`]) } });
  await WorkItem.deleteMany({ projectId, _id: ids });
  return items;
}
