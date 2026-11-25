import { addDays, inRanges, weekday, type DateRange } from "./capacity";
import { isFinished } from "./workflow";

export type DevelopmentRange = { plannedStartDate?: string | null; plannedFinishDate?: string | null };
export type SprintAllocation = { developmentDays: number; qaDays: number; deploymentDays: number };
export type SprintConfiguration = Partial<SprintAllocation> & { durationDays?: number };
export type SprintInput = SprintConfiguration & { name: string; startDate: string; rescheduleWork?: boolean };
export type SprintRow = SprintConfiguration & { id: string; projectId: string; name: string; startDate: string; workingDates: string[] };
export const DEFAULT_SPRINT_ALLOCATION: Readonly<SprintAllocation> = { developmentDays: 6, qaDays: 3, deploymentDays: 1 };
// Bound calendar generation and previews to the existing ten-year search horizon.
export const MAX_SPRINT_DAYS = 3660;
export const SPRINT_PHASE_LABEL = { upcoming: "Upcoming", development: "Development", qa: "QA + bug fixes", deployment: "Deployment", elapsed: "Elapsed" } as const;

export function sprintAllocation(durationDays = 10, input: Partial<SprintAllocation> = {}): SprintAllocation {
  if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > MAX_SPRINT_DAYS) throw new Error(`Sprint duration must be a whole number from 1 to ${MAX_SPRINT_DAYS} working days.`);
  const keys = ["developmentDays", "qaDays", "deploymentDays"] as const;
  if (durationDays === 10 && keys.every(key => input[key] === undefined)) return { ...DEFAULT_SPRINT_ALLOCATION };
  for (const key of keys) if (!Number.isInteger(input[key]) || input[key]! < 0) throw new Error("Enter nonnegative whole days for Development, QA and Deployment / DevOps, including 0 for unused teams.");
  const allocation = input as SprintAllocation;
  if (durationDays === 10 && keys.some(key => allocation[key] !== DEFAULT_SPRINT_ALLOCATION[key])) throw new Error("A 10-day sprint uses 6 Development, 3 QA and 1 Deployment day.");
  if (keys.reduce((sum, key) => sum + allocation[key], 0) !== durationDays) throw new Error("Team allocations must add up to the sprint duration.");
  return { developmentDays: allocation.developmentDays, qaDays: allocation.qaDays, deploymentDays: allocation.deploymentDays };
}

export function isCalendarDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

/** Snapshot the shared delivery calendar; personal leave never moves a sprint. */
export function buildSprintDates(startDate: string, workDays: readonly number[], holidays: DateRange[], durationDays = 10): string[] {
  if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > MAX_SPRINT_DAYS) throw new Error(`Sprint duration must be a whole number from 1 to ${MAX_SPRINT_DAYS} working days.`);
  if (!isCalendarDate(startDate)) throw new Error("Pick a valid sprint start date.");
  if (!workDays.length || workDays.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) throw new Error("Configure at least one valid working day.");
  const working = (date: string) => workDays.includes(weekday(date)) && !inRanges(date, holidays);
  if (!working(startDate)) throw new Error("The sprint must start on a working day outside shared holidays.");
  const dates: string[] = [];
  for (let date = startDate, guard = 0; dates.length < durationDays && guard < 3660; date = addDays(date, 1), guard++) {
    if (working(date)) dates.push(date);
  }
  if (dates.length !== durationDays) throw new Error(`Could not find ${durationDays} working days for this sprint.`);
  return dates;
}

export function sprintPhases(dates: readonly string[], input?: Partial<SprintAllocation>) {
  const { developmentDays: dev, qaDays: qa, deploymentDays: deploy } = sprintAllocation(dates.length, input);
  if (dates.some((d, i) => !isCalendarDate(d) || (i > 0 && d <= dates[i - 1]))) throw new Error("The sprint needs ordered working dates.");
  return { devStart: dev ? dates[0] : null, devEnd: dev ? dates[dev - 1] : null, qaStart: qa ? dates[dev] : null, qaEnd: qa ? dates[dev + qa - 1] : null, deployDate: deploy ? dates[dev + qa] : null, endDate: dates[dates.length - 1] };
}

export function sprintSegments(dates: readonly string[], input?: Partial<SprintAllocation>) {
  const allocation = sprintAllocation(dates.length, input);
  const phases = sprintPhases(dates, allocation);
  return [
    { phase: "development", label: "Development", days: allocation.developmentDays, from: phases.devStart, to: phases.devEnd },
    { phase: "qa", label: "QA + bug fixes", days: allocation.qaDays, from: phases.qaStart, to: phases.qaEnd },
    { phase: "deployment", label: "Deployment", days: allocation.deploymentDays, from: phases.deployDate, to: allocation.deploymentDays > 1 ? phases.endDate : null },
  ].filter((segment): segment is typeof segment & { from: string } => segment.days > 0 && segment.from !== null);
}

export function sprintPhase(dates: readonly string[], today: string, input?: Partial<SprintAllocation>): keyof typeof SPRINT_PHASE_LABEL {
  const p = sprintPhases(dates, input);
  if (today < dates[0]) return "upcoming";
  if (today > p.endDate) return "elapsed";
  if (p.deployDate && today >= p.deployDate) return "deployment";
  if (p.qaStart && today >= p.qaStart) return "qa";
  return "development";
}

export function developmentRangeError(dates: readonly string[], range: DevelopmentRange, input?: Partial<SprintAllocation>): string | null {
  const { plannedStartDate: start, plannedFinishDate: finish } = range;
  if (!start || !finish) return "Set both development start and finish dates.";
  if (!isCalendarDate(start) || !isCalendarDate(finish)) return "Pick valid development dates.";
  if (finish < start) return "Development finish must be on or after its start.";
  let count: number;
  try { sprintPhases(dates, input); count = sprintAllocation(dates.length, input).developmentDays; }
  catch (error) { return (error as Error).message; }
  const dev = dates.slice(0, count);
  if (!dev.includes(start) || !dev.includes(finish)) return count === 6 ? "Development dates must be working days within this sprint's first six days." : `Development dates must be within this sprint's ${count} allocated Development days.`;
  return null;
}

/** Only used after the admin explicitly accepts shifting a committed plan. */
export function shiftDevelopmentRange(from: readonly string[], to: readonly string[], range: DevelopmentRange, fromAllocation?: Partial<SprintAllocation>, toAllocation?: Partial<SprintAllocation>) {
  const error = developmentRangeError(from, range, fromAllocation);
  if (error) throw new Error(error);
  const shifted = { plannedStartDate: to[from.indexOf(range.plannedStartDate!)], plannedFinishDate: to[from.indexOf(range.plannedFinishDate!)] };
  const targetError = developmentRangeError(to, shifted, toAllocation);
  if (targetError) throw new Error(targetError);
  return shifted;
}

export function rollupSchedule(items: (DevelopmentRange & { isProposed?: boolean })[]) {
  const approved = items.filter((i) => !i.isProposed);
  const unplannedCount = approved.filter((i) => !i.plannedStartDate || !i.plannedFinishDate).length;
  const complete = approved.length > 0 && unplannedCount === 0;
  return {
    plannedStartDate: complete ? approved.map((i) => i.plannedStartDate!).sort()[0] : null,
    plannedFinishDate: complete ? approved.map((i) => i.plannedFinishDate!).sort().at(-1)! : null,
    unplannedCount,
  };
}

type SummaryItem = { id: string; parentId?: string | null; estimateHours: number; loggedMin: number; status: string; isProposed?: boolean };
export function sprintSummary(items: SummaryItem[]) {
  const approved = items.filter((i) => !i.isProposed);
  const parents = new Set(approved.map((i) => i.parentId).filter(Boolean));
  const leaves = approved.filter((i) => !parents.has(i.id));
  const estimateHours = leaves.reduce((sum, i) => sum + i.estimateHours, 0);
  const done = leaves.filter((i) => isFinished(i.status)).reduce((sum, i) => sum + i.estimateHours, 0);
  return { taskCount: new Set(approved.map((i) => i.parentId || i.id)).size, subtaskCount: approved.filter((i) => i.parentId).length, estimateHours, loggedMin: leaves.reduce((sum, i) => sum + i.loggedMin, 0), progress: estimateHours ? Math.round(done / estimateHours * 100) : 0 };
}
