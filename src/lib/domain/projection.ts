import { capacityOn, subtractWorkingDays, addDays, type DateRange, type WorkCalendar } from "./capacity";
import { isFinished } from "./workflow";

export type Health = "on_track" | "at_risk" | "will_miss";
export const HEALTH_LABEL: Record<Health, string> = { on_track: "On track", at_risk: "At risk", will_miss: "Will miss" };

export type PItem = {
  id: string;
  projectId: string;
  assigneeId: string | null;
  estimateHours: number;
  actualHours: number;
  status: string;
  priority: "low" | "medium" | "high" | "critical";
  queueOrder: number;
  createdAt: string;
  blockedByItemIds: string[];
  plannedStartDate?: string | null;
  plannedFinishDate?: string | null;
  developmentDeadline?: string | null;
};
export type PPerson = WorkCalendar & { id: string };
export type PProject = { id: string; startDate: string; deadline: string };

export type ItemProjection = { start: string | null; finish: string | null; remainingHours: number; overEstimate: boolean; missesDevelopment?: boolean };
export type ProjectProjection = { finish: string | null; health: Health };

type Input = {
  items: PItem[];
  people: PPerson[];
  projects: PProject[];
  today: string;
  holidays: DateRange[];
  overRemainderPct: number;
  bufferDays: number;
};

const RANK = { critical: 0, high: 1, medium: 2, low: 3 } as const;
type Pos = { date: string; used: number };
const later = (a: Pos, b: Pos) => (a.date > b.date || (a.date === b.date && a.used > b.used) ? a : b);
const MAX_DAYS = 3650;

/** Remaining effort: what's left of the estimate, or a configurable share of it once over. */
export function remainingFor(estimate: number, actual: number, overPct: number) {
  if (estimate > 0 && actual >= estimate) return { remaining: Math.round(estimate * overPct) / 100, over: true };
  return { remaining: Math.max(estimate - actual, 0), over: false };
}

export function healthFor(finish: string | null, deadline: string, bufferDays: number): Health {
  if (!finish) return "on_track";
  if (finish <= subtractWorkingDays(deadline, bufferDays)) return "on_track";
  return finish <= deadline ? "at_risk" : "will_miss";
}

/** §5.10: a simple, explainable forward scheduler across all projects. */
export function project(input: Input) {
  const people = new Map(input.people.map((p) => [p.id, p]));
  const projects = new Map(input.projects.map((p) => [p.id, p]));
  const todo = input.items.filter((i) => !isFinished(i.status) && i.assigneeId && people.has(i.assigneeId));
  const ids = new Set(todo.map((i) => i.id));

  const cmp = (a: PItem, b: PItem) =>
    RANK[a.priority] - RANK[b.priority] || a.queueOrder - b.queueOrder || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);

  // Kahn's algorithm: blocked-by order first, then priority → manual order → creation.
  const deps = new Map(todo.map((i) => [i.id, i.blockedByItemIds.filter((b) => ids.has(b) && b !== i.id)]));
  const order: PItem[] = [];
  const pending = new Set(ids);
  while (pending.size) {
    const ready = todo.filter((i) => pending.has(i.id) && deps.get(i.id)!.every((d) => !pending.has(d))).sort(cmp);
    const next = ready[0] ?? todo.filter((i) => pending.has(i.id)).sort(cmp)[0]; // break cycles
    order.push(next);
    pending.delete(next.id);
  }

  const finishPos = new Map<string, Pos>();
  const items: Record<string, ItemProjection> = {};
  // BUG-05: hours the scheduler puts on each person's days, so windows can count only what falls inside.
  const allocation: Record<string, Record<string, number>> = {};

  for (const it of order) {
    const person = people.get(it.assigneeId!)!;
    const proj = projects.get(it.projectId);
    const { remaining, over } = remainingFor(it.estimateHours, it.actualHours, input.overRemainderPct);
    let pos: Pos = { date: input.today, used: 0 };
    const earliest = proj && proj.startDate > input.today ? proj.startDate : input.today;
    pos = later(pos, { date: earliest, used: 0 });
    if (it.plannedStartDate) pos = later(pos, { date: it.plannedStartDate, used: 0 });
    for (const b of deps.get(it.id)!) {
      const f = finishPos.get(b);
      if (f) pos = later(pos, f);
    }

    let left = remaining;
    let start: string | null = null;
    let finish: string | null = null;
    let { date, used } = pos;
    if (left <= 0) {
      start = finish = date;
    } else {
      for (let guard = 0; guard < MAX_DAYS; guard++) {
        used = Math.max(used, allocation[person.id]?.[date] ?? 0);
        const avail = capacityOn(date, person, input.holidays) - used;
        if (avail > 1e-9) {
          const take = Math.min(avail, left);
          const day = (allocation[person.id] ??= {});
          day[date] = (day[date] ?? 0) + take;
          start ??= date;
          left -= take;
          used += take;
          if (left <= 1e-9) {
            finish = date;
            break;
          }
        }
        date = addDays(date, 1);
        used = 0;
      }
    }
    const end = { date, used };
    finishPos.set(it.id, end);
    items[it.id] = { start, finish, remainingHours: Math.round(remaining * 100) / 100, overEstimate: over };
    if (it.developmentDeadline) items[it.id].missesDevelopment = !finish || finish > it.developmentDeadline;
  }

  const projOut: Record<string, ProjectProjection> = {};
  for (const p of input.projects) {
    const finishes = todo.filter((i) => i.projectId === p.id).map((i) => items[i.id]?.finish).filter((f): f is string => !!f);
    const finish = finishes.length ? finishes.sort().at(-1)! : null;
    projOut[p.id] = { finish, health: healthFor(finish, p.deadline, input.bufferDays) };
  }
  return { items, projects: projOut, allocation };
}
