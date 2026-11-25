import "server-only";
import { Leave, User, WorkItem } from "./models";
import { UserError } from "./auth";
import type { ProposalCapacityContext, ProposalPlan } from "@/lib/domain/proposals";
import { FINISHED } from "@/lib/domain/workflow";

export async function proposalContext(parentId: unknown, assigneeId?: unknown) {
  if (!parentId) return {};
  const parent = await WorkItem.findById(parentId).lean();
  if (!parent) throw new UserError("The parent task no longer exists.");
  const children = await WorkItem.find({ parentId: parent._id, isProposed: false }).lean();
  const owner = assigneeId ?? parent.assigneeId;
  const users = await User.find({ _id: { $in: [owner, ...children.map((child) => child.assigneeId)].filter(Boolean) } }, { name: 1, workDays: 1, capacityHoursPerDay: 1 }).lean();
  const person = users.find((user) => String(user._id) === String(owner));
  const leaves = await Leave.find({ $or: [{ userId: owner }, { userId: null }] }).lean();
  const allocations = await WorkItem.find({ assigneeId: owner, isProposed: false, status: { $nin: FINISHED } }).lean();
  const parents = new Set((await WorkItem.distinct("parentId", { parentId: { $in: allocations.map((row) => row._id) }, isProposed: false })).map(String));
  const plan = (item: { estimateHours?: number | null; plannedStartDate?: string | null; plannedFinishDate?: string | null }): ProposalPlan => ({ estimateHours: item.estimateHours ?? 0, plannedStartDate: item.plannedStartDate ?? null, plannedFinishDate: item.plannedFinishDate ?? null });
  const capacity: ProposalCapacityContext = { assigneeName: person?.name ?? "Assignee", workDays: person?.workDays?.length ? person.workDays : [1, 2, 3, 4, 5], hoursPerDay: person?.capacityHoursPerDay ?? 8, leaves: leaves.map((leave) => ({ from: leave.from, to: leave.to })), includeRemainder: String(parent.assigneeId) === String(owner), allocations: allocations.filter((row) => !parents.has(String(row._id)) && String(row._id) !== String(parent._id)).map(plan) };
  return { parentPlan: plan(parent), originalPlan: plan(parent.originalPlan ?? parent), approvedChildren: children.map((child) => ({ ...plan(child), title: child.title, assigneeName: users.find((user) => String(user._id) === String(child.assigneeId))?.name ?? "Unassigned" })), capacity };
}
