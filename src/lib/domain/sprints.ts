import { addDays, inRanges, weekday, type DateRange } from "./capacity";
import { isFinished } from "./workflow";

export type DevelopmentRange = { plannedStartDate?: string | null; plannedFinishDate?: string | null };
export type SprintRow = { id: string; projectId: string; name: string; startDate: string; workingDates: string[] };
export const SPRINT_PHASE_LABEL = { upcoming: "Upcoming", development: "Development", qa: "QA + bug fixes", deployment: "Deployment", elapsed: "Elapsed" } as const;

export function isCalendarDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

/** Snapshot the shared delivery calendar; personal leave never moves a sprint. */
export function buildSprintDates(startDate: string, workDays: readonly number[], holidays: DateRange[]): string[] {
  if (!isCalendarDate(startDate)) throw new Error("Pick a valid sprint start date.");
  if (!workDays.length || workDays.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) throw new Error("Configure at least one valid working day.");
  const working = (date: string) => workDays.includes(weekday(date)) && !inRanges(date, holidays);
  if (!working(startDate)) throw new Error("The sprint must start on a working day outside shared holidays.");
  const dates: string[] = [];
  for (let date = startDate, guard = 0; dates.length < 10 && guard < 3660; date = addDays(date, 1), guard++) {
    if (working(date)) dates.push(date);
  }
  if (dates.length !== 10) throw new Error("Could not find ten working days for this sprint.");
  return dates;
}

export function sprintPhases(dates: readonly string[]) {
  if (dates.length !== 10 || dates.some((d, i) => !isCalendarDate(d) || (i > 0 && d <= dates[i - 1]))) throw new Error("The sprint needs ten ordered working dates.");
  return { devStart: dates[0], devEnd: dates[5], qaStart: dates[6], qaEnd: dates[8], deployDate: dates[9], endDate: dates[9] };
}

export function sprintPhase(dates: readonly string[], today: string): keyof typeof SPRINT_PHASE_LABEL {
  const p = sprintPhases(dates);
  if (today < p.devStart) return "upcoming";
  if (today < p.qaStart) return "development";
  if (today < p.deployDate) return "qa";
  return today === p.deployDate ? "deployment" : "elapsed";
}

export function developmentRangeError(dates: readonly string[], range: DevelopmentRange): string | null {
  const { plannedStartDate: start, plannedFinishDate: finish } = range;
  if (!start || !finish) return "Set both development start and finish dates.";
  if (!isCalendarDate(start) || !isCalendarDate(finish)) return "Pick valid development dates.";
  if (finish < start) return "Development finish must be on or after its start.";
  const dev = dates.slice(0, 6);
  if (!dev.includes(start) || !dev.includes(finish)) return "Development dates must be working days within this sprint's first six days.";
  return null;
}

/** Only used after the admin explicitly accepts shifting a committed plan. */
export function shiftDevelopmentRange(from: readonly string[], to: readonly string[], range: DevelopmentRange) {
  const error = developmentRangeError(from, range);
  if (error) throw new Error(error);
  sprintPhases(to);
  return { plannedStartDate: to[from.indexOf(range.plannedStartDate!)], plannedFinishDate: to[from.indexOf(range.plannedFinishDate!)] };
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
