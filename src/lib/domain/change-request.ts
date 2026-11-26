import { project, type PItem, type PPerson, type PProject, type Health } from "./projection";
import { isFinished } from "./workflow";
import type { DateRange } from "./capacity";

export type Change =
  | { kind: "add"; tempId: string; title: string; assigneeId: string | null; estimateHours: number; priority: PItem["priority"]; description?: string; sprintId?: string; plannedStartDate?: string | null; plannedFinishDate?: string | null }
  | { kind: "remove"; itemId: string }
  | { kind: "reestimate"; itemId: string; estimateHours: number };

export function applyChanges(items: PItem[], projectId: string, changes: Change[]): PItem[] {
  const removed = new Set(changes.filter((c) => c.kind === "remove").map((c) => (c as { itemId: string }).itemId));
  const re = new Map(changes.filter((c) => c.kind === "reestimate").map((c) => [(c as { itemId: string }).itemId, (c as { estimateHours: number }).estimateHours]));
  const kept = items.filter((i) => !removed.has(i.id)).map((i) => (re.has(i.id) ? { ...i, estimateHours: re.get(i.id)! } : i));
  const added: PItem[] = changes
    .filter((c): c is Extract<Change, { kind: "add" }> => c.kind === "add")
    .map((c) => ({
      id: `new:${c.tempId}`,
      projectId,
      assigneeId: c.assigneeId,
      estimateHours: c.estimateHours,
      actualHours: 0,
      status: "todo",
      priority: c.priority,
      queueOrder: 0,
      createdAt: "9999-12-31T00:00:00Z",
      blockedByItemIds: [],
      plannedStartDate: c.plannedStartDate,
      plannedFinishDate: c.plannedFinishDate,
    }));
  return [...kept, ...added];
}

type Ctx = { people: PPerson[]; projects: PProject[]; today: string; holidays: DateRange[]; overRemainderPct: number; bufferDays: number };
export type PreviewSide = { finish: string | null; health: Health; totalHours: number };

/** CHG-2: what the change does to the finish date, health and each person's queue. */
export function previewChanges(input: Ctx & { items: PItem[]; projectId: string; changes: Change[] }) {
  const after = applyChanges(input.items, input.projectId, input.changes);
  const side = (items: PItem[]): PreviewSide => {
    const r = project({ ...input, items }).projects[input.projectId];
    const total = items.filter((i) => i.projectId === input.projectId).reduce((s, i) => s + i.estimateHours, 0);
    return { finish: r?.finish ?? null, health: r?.health ?? "on_track", totalHours: total };
  };
  // Workload = remaining hours per person across all projects.
  const load = (items: PItem[]) => {
    const m = new Map<string, number>();
    for (const i of items) if (i.assigneeId && !isFinished(i.status)) m.set(i.assigneeId, (m.get(i.assigneeId) ?? 0) + Math.max(i.estimateHours - i.actualHours, 0));
    return m;
  };
  const lb = load(input.items);
  const la = load(after);
  const people = [...new Set([...lb.keys(), ...la.keys()])];
  return {
    before: side(input.items),
    after: side(after),
    workload: people
      .map((personId) => ({ personId, before: lb.get(personId) ?? 0, after: la.get(personId) ?? 0 }))
      .filter((w) => w.before !== w.after),
  };
}

export type Baseline = { items: { id: string; estimateHours: number; assigneeId: string | null }[]; totalHours: number };

export function snapshotBaseline(items: Pick<PItem, "id" | "estimateHours" | "assigneeId">[]): Baseline {
  return {
    items: items.map((i) => ({ id: i.id, estimateHours: i.estimateHours, assigneeId: i.assigneeId })),
    totalHours: items.reduce((s, i) => s + i.estimateHours, 0),
  };
}

export function diffBaselines(a: Baseline, b: Baseline) {
  const am = new Map(a.items.map((i) => [i.id, i]));
  const bm = new Map(b.items.map((i) => [i.id, i]));
  return {
    hoursDelta: b.totalHours - a.totalHours,
    added: b.items.filter((i) => !am.has(i.id)).map((i) => i.id),
    removed: a.items.filter((i) => !bm.has(i.id)).map((i) => i.id),
    changed: b.items.filter((i) => am.has(i.id) && (am.get(i.id)!.estimateHours !== i.estimateHours || am.get(i.id)!.assigneeId !== i.assigneeId)).map((i) => i.id),
  };
}
