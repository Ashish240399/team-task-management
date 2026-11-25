import { remainderAfterFirstSubtask } from "./subtasks";
import { isCalendarDate, rollupSchedule, type DevelopmentRange, type SprintAllocation } from "./sprints";
import { capacityBetween, type WorkCalendar } from "./capacity";

export type ProposalPlan = DevelopmentRange & { estimateHours: number; isProposed?: boolean; title?: string; assigneeName?: string };
export type ProposalCapacityContext = WorkCalendar & { assigneeName: string; includeRemainder: boolean; allocations: ProposalPlan[] };
export type ProposalRequest = ProposalPlan & { title: string; description: string; reason: string };
export type ProposalDecision = { title?: string; description?: string; scopeConfirmed?: boolean; scopeReason?: string; impactKey?: string };
export type ProposalReviewData = Partial<ProposalRequest> & {
  id: string; title: string; description: string; workingDates?: string[]; allocation?: Partial<SprintAllocation>;
  request?: ProposalRequest | null; originalPlan?: ProposalPlan | null;
  parentPlan?: ProposalPlan; approvedChildren?: ProposalPlan[];
  capacity?: ProposalCapacityContext;
};

/** The first split transfers scope; later approved children add to the existing leaves. */
export function proposalImpact(parent: ProposalPlan, children: ProposalPlan[], candidate: ProposalPlan) {
  const approved = children.filter((child) => !child.isProposed);
  const currentHours = approved.length ? approved.reduce((sum, child) => sum + child.estimateHours, 0) : parent.estimateHours;
  const remainderHours = approved.length ? 0 : remainderAfterFirstSubtask(currentHours, candidate.estimateHours);
  const current = approved.length ? rollupSchedule(approved) : parent;
  const resulting = [...approved, candidate, ...(remainderHours ? [{ ...parent, estimateHours: remainderHours }] : [])];
  const { plannedStartDate, plannedFinishDate } = rollupSchedule(resulting);
  const resultingHours = Math.round(resulting.reduce((sum, child) => sum + child.estimateHours, 0) * 4) / 4;
  const requiresScopeApproval = resultingHours > currentHours || !!(current.plannedStartDate && plannedStartDate && plannedStartDate < current.plannedStartDate) || !!(current.plannedFinishDate && plannedFinishDate && plannedFinishDate > current.plannedFinishDate);
  return { currentHours, resultingHours, remainderHours, plannedStartDate, plannedFinishDate, requiresScopeApproval,
    key: JSON.stringify([currentHours, current.plannedStartDate ?? null, current.plannedFinishDate ?? null, resultingHours, plannedStartDate, plannedFinishDate]) };
}

/** Planned allocation warnings are advisory; the server separately validates each final estimate. */
export function proposalCapacity(context: ProposalCapacityContext, candidate: ProposalPlan, parent: ProposalPlan, remainderHours: number) {
  const start = candidate.plannedStartDate ?? "", finish = candidate.plannedFinishDate ?? "";
  if (!isCalendarDate(start) || !isCalendarDate(finish) || finish < start) return { availableHours: 0, plannedHours: 0, individualExceeded: false, warnings: [] as string[] };
  const availableHours = capacityBetween(start, finish, context, []);
  const allocations = [...context.allocations, ...(context.includeRemainder && remainderHours ? [{ ...parent, estimateHours: remainderHours }] : [])];
  let plannedHours = candidate.estimateHours;
  let unplanned = 0;
  for (const allocation of allocations) {
    const from = allocation.plannedStartDate ?? "", to = allocation.plannedFinishDate ?? "";
    if (!isCalendarDate(from) || !isCalendarDate(to) || to < from) { unplanned++; continue; }
    const overlapStart = from > start ? from : start, overlapFinish = to < finish ? to : finish;
    if (overlapStart > overlapFinish) continue;
    const totalCapacity = capacityBetween(from, to, context, []);
    const overlapCapacity = capacityBetween(overlapStart, overlapFinish, context, []);
    plannedHours += totalCapacity ? allocation.estimateHours * overlapCapacity / totalCapacity : allocation.estimateHours;
  }
  plannedHours = Math.round(plannedHours * 100) / 100;
  const warnings: string[] = [];
  const individualExceeded = candidate.estimateHours > availableHours;
  if (individualExceeded) warnings.push(`The proposed estimate exceeds ${context.assigneeName}'s ${availableHours} h capacity in these dates.`);
  if (plannedHours > availableHours) warnings.push(`${context.assigneeName} has approximately ${plannedHours} h planned against ${availableHours} h available in these dates, including this proposal. Other assignments compete for the same capacity.`);
  if (unplanned) warnings.push(`${unplanned} existing assignments have no valid development dates; their capacity impact cannot be calculated.`);
  return { availableHours, plannedHours, individualExceeded, warnings };
}
