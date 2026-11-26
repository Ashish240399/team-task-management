import "server-only";
import { Types } from "mongoose";
import { Leave, Project, Sprint, User, WorkItem } from "./models";
import { UserError } from "./auth";
import { getSettings } from "./work";
import { serialize } from "./serialize";
import { buildSprintDates, developmentRangeError, shiftDevelopmentRange, sprintAllocation, sprintPhases, type DevelopmentRange, type SprintAllocation, type SprintInput, type SprintRow } from "@/lib/domain/sprints";
import { addDays, capacityOn } from "@/lib/domain/capacity";
import { sprintSchema } from "@/lib/validation";
import { canDevelop } from "@/lib/domain/permissions";

type ScheduleInput = DevelopmentRange & { sprintId?: string | null; assigneeId?: string | null; estimateHours: number };
type Parent = { projectId: unknown; sprintId?: unknown };
const dateOf = (value: Date | string) => new Date(value).toISOString().slice(0, 10);

export async function projectSprints(projectId: string | Types.ObjectId): Promise<SprintRow[]> {
  return serialize(await Sprint.find({ projectId }).sort({ startDate: 1 }).lean());
}

export async function loadProjectSprint(projectId: string | Types.ObjectId, sprintId: string) {
  if (!Types.ObjectId.isValid(sprintId)) throw new UserError("Choose a sprint from this project.");
  const sprint = await Sprint.findById(sprintId).lean();
  if (!sprint || String(sprint.projectId) !== String(projectId)) throw new UserError("Choose a sprint from this project.");
  return sprint;
}

/** One boundary for every path creating or rescheduling committed work. */
export async function validateItemSchedule(projectId: string | Types.ObjectId, input: ScheduleInput, parent?: Parent | null, draftWorkingDates?: readonly string[], draftAllocation?: SprintAllocation) {
  if (parent && String(parent.projectId) !== String(projectId)) throw new UserError("The parent task belongs to a different project.");
  if (parent && input.sprintId && input.sprintId !== String(parent.sprintId)) throw new UserError("Subtasks must inherit their task's sprint.");
  const sprintId = parent ? String(parent.sprintId ?? "") : input.sprintId;
  if (!sprintId || !Types.ObjectId.isValid(sprintId)) throw new UserError("Choose a sprint before creating or scheduling work.");
  const sprint = await loadProjectSprint(projectId, sprintId);
  const workingDates = draftWorkingDates ?? sprint.workingDates as string[];
  const allocation = draftAllocation ?? sprint;
  const rangeError = developmentRangeError(workingDates, input, allocation);
  if (rangeError) throw new UserError(rangeError);
  if (!input.assigneeId) return { sprintId, plannedStartDate: input.plannedStartDate!, plannedFinishDate: input.plannedFinishDate! };
  const person = await User.findById(input.assigneeId, { isActive: 1, roles: 1, workDays: 1, capacityHoursPerDay: 1 }).lean();
  const project = await Project.findById(projectId, { memberIds: 1 }).lean();
  const leave = await Leave.find({ $or: [{ userId: input.assigneeId }, { userId: null }] }).lean();
  if (!project?.memberIds.some((id: Types.ObjectId) => String(id) === input.assigneeId)) throw new UserError("Add the assignee to this project first.");
  if (!person?.isActive) throw new UserError("Choose an active project member.");
  if (!canDevelop({ roles: person.roles ?? [] })) throw new UserError("Assign development work to a developer. QA testers are added to the project.");
  const calendar = { workDays: person.workDays?.length ? person.workDays : [1, 2, 3, 4, 5], hoursPerDay: person.capacityHoursPerDay ?? 8, leaves: leave.map((l) => ({ from: l.from, to: l.to })) };
  const capacity = workingDates.slice(0, sprintAllocation(workingDates.length, allocation).developmentDays).filter((d) => d >= input.plannedStartDate! && d <= input.plannedFinishDate!).reduce((sum, d) => sum + capacityOn(d, calendar, []), 0);
  if (!Number.isFinite(input.estimateHours) || input.estimateHours <= 0 || input.estimateHours > capacity) throw new UserError(`The estimate exceeds the assignee's ${capacity} h capacity in these development dates. Adjust the dates, estimate or assignee.`);
  return { sprintId, plannedStartDate: input.plannedStartDate!, plannedFinishDate: input.plannedFinishDate! };
}

export async function validateSprintDraft(projectId: string, input: SprintInput, sprintId?: string) {
  if (!Types.ObjectId.isValid(projectId) || (sprintId && !Types.ObjectId.isValid(sprintId))) throw new UserError("Project or sprint not found.");
  const project = await Project.findById(projectId).lean();
  const settings = await getSettings();
  const holidays = await Leave.find({ userId: null }).lean();
  const siblings = await Sprint.find({ projectId }).lean();
  const existing = sprintId ? await Sprint.findById(sprintId).lean() : null;
  if (!project) throw new UserError("Project not found.");
  if (sprintId && (!existing || String(existing.projectId) !== projectId)) throw new UserError("Sprint not found in this project.");
  const config = existing ? { durationDays: existing.durationDays ?? existing.workingDates.length, developmentDays: existing.developmentDays, qaDays: existing.qaDays, deploymentDays: existing.deploymentDays } : {};
  const value = sprintSchema.parse({ ...config, ...input });
  const durationDays = value.durationDays ?? 10;
  const allocation = sprintAllocation(durationDays, value);
  if (siblings.some((s) => String(s._id) !== sprintId && s.name.localeCompare(value.name, "en", { sensitivity: "accent" }) === 0)) throw new UserError("A sprint with this name already exists in this project. Choose a different name.");
  let workingDates: string[];
  try { workingDates = existing?.startDate === value.startDate && existing.workingDates.length === durationDays ? [...existing.workingDates] : buildSprintDates(value.startDate, settings.defaultWorkDays, holidays.map((h) => ({ from: h.from, to: h.to })), durationDays); }
  catch (error) { throw new UserError((error as Error).message); }
  const end = sprintPhases(workingDates, allocation).endDate;
  if (value.startDate < dateOf(project.startDate) || end > dateOf(project.deadline)) throw new UserError("The sprint must fit between the project's start date and deadline.");
  const others = siblings.filter(s => String(s._id) !== sprintId);
  const overlaps = others.filter(s => value.startDate <= s.workingDates.at(-1)! && end >= s.startDate);
  if (overlaps.length) {
    const names = overlaps.map(s => `“${s.name}” (${s.startDate} through ${s.workingDates.at(-1)})`).join(", ");
    let candidate = addDays(value.startDate, 1);
    let freeStart: string | undefined;
    const sharedHolidays = holidays.map(h => ({ from: h.from, to: h.to }));
    for (let guard = 0; guard < 3660 && candidate <= dateOf(project.deadline); guard++, candidate = addDays(candidate, 1)) {
      let proposed: string[];
      try { proposed = buildSprintDates(candidate, settings.defaultWorkDays, sharedHolidays, durationDays); }
      catch { continue; }
      const proposedEnd = proposed.at(-1)!;
      if (proposedEnd > dateOf(project.deadline)) break;
      if (!others.some(s => candidate <= s.workingDates.at(-1)! && proposedEnd >= s.startDate)) { freeStart = candidate; break; }
    }
    throw new UserError(`This sprint overlaps ${names}. ${freeStart ? `The earliest free start on or after the requested date is ${freeStart}.` : `There is no room for ${durationDays === 10 ? "ten" : durationDays} working days before the project deadline; change the project dates or reschedule existing sprints.`}`);
  }
  const scheduleUpdates: { id: string; plannedStartDate: string; plannedFinishDate: string }[] = [];
  if (sprintId) {
    const datesChanged = !!existing && JSON.stringify(existing.workingDates) !== JSON.stringify(workingDates);
    const developmentChanged = datesChanged || !!existing && sprintAllocation(existing.workingDates.length, existing).developmentDays !== allocation.developmentDays;
    const items = await WorkItem.find({ sprintId }).lean();
    if (!value.rescheduleWork) {
      const affected = items.filter((item) => !item.isProposed && developmentRangeError(workingDates, item, allocation));
      if (affected.length) throw new UserError(`${affected.length} committed item schedule${affected.length === 1 ? " falls" : "s fall"} outside the new development dates. Select “Shift existing development schedules” to move the work with this sprint.`);
    }
    const parents = new Set(items.filter((i) => !i.isProposed && i.parentId).map((i) => String(i.parentId)));
    for (const item of items) {
      if (item.isProposed) continue;
      let shifted = { plannedStartDate: item.plannedStartDate!, plannedFinishDate: item.plannedFinishDate! };
      if (value.rescheduleWork && existing && datesChanged) {
        try { shifted = shiftDevelopmentRange(existing.workingDates, workingDates, item, existing, allocation); }
        catch (error) { throw new UserError(`Reschedule “${item.title ?? "existing work"}”: ${(error as Error).message}`); }
      }
      if (developmentRangeError(workingDates, shifted, allocation)) throw new UserError(`Reschedule “${item.title ?? "existing work"}” before changing these sprint development dates.`);
      if (developmentChanged && !parents.has(String(item._id))) await validateItemSchedule(projectId, { ...shifted, sprintId, assigneeId: item.assigneeId?.toString(), estimateHours: item.estimateHours }, null, workingDates, allocation);
      if (value.rescheduleWork && datesChanged) {
        scheduleUpdates.push({ id: String(item._id), ...shifted });
      }
    }
  }
  return { name: value.name, startDate: value.startDate, projectId, durationDays, ...allocation, workingDates, scheduleUpdates };
}

export async function assertProjectSprintBounds(projectId: string, startDate: Date, deadline: Date) {
  const sprints = await Sprint.find({ projectId }).lean();
  if (sprints.some((s) => s.startDate < dateOf(startDate) || s.workingDates.at(-1)! > dateOf(deadline))) throw new UserError("Reschedule the project's sprints before moving these dates inside a sprint.");
}
