export const ORIGINS = ["original", "late_stakeholder", "late_missed"] as const;
export type Origin = (typeof ORIGINS)[number];

export const ORIGIN_LABEL: Record<Origin, string> = {
  original: "Original (PRD)",
  late_stakeholder: "Late — stakeholder",
  late_missed: "Late — missed by me",
};

/** Planning = still reading the PRD; once the project runs, new work is late by default. */
export const defaultOrigin = (projectStatus: string): Origin => (projectStatus === "planning" ? "original" : "late_stakeholder");

/** Fill in who/when/type, including for items created before these fields existed. */
export function resolveOrigin(
  item: { origin?: Origin | null; addedViaCrId?: unknown; requestedBy?: string | null; requestedAt?: Date | string | null; createdAt: Date | string },
  adminName: string,
) {
  return {
    origin: item.origin ?? (item.addedViaCrId ? "late_stakeholder" : "original"),
    requestedBy: item.requestedBy?.trim() || adminName,
    requestedAt: new Date(item.requestedAt ?? item.createdAt).toISOString(),
  } as { origin: Origin; requestedBy: string; requestedAt: string };
}

/** How much of the scope arrived late, and from whom. Hours are estimates. */
export function lateSummary(items: { origin: Origin; requestedBy: string; estimateHours: number; loggedMin: number }[]) {
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const totalHours = items.reduce((s, i) => s + i.estimateHours, 0);
  const groups = new Map<string, { name: string; origin: Origin; items: number; hours: number; loggedMin: number }>();
  for (const i of items) {
    if (i.origin === "original") continue;
    const key = `${i.origin}|${i.requestedBy.trim().toLowerCase()}`;
    const g = groups.get(key) ?? { name: i.requestedBy.trim(), origin: i.origin, items: 0, hours: 0, loggedMin: 0 };
    g.items += 1;
    g.hours = r2(g.hours + i.estimateHours);
    g.loggedMin += i.loggedMin;
    groups.set(key, g);
  }
  const byRequester = [...groups.values()].sort((a, b) => b.hours - a.hours || a.name.localeCompare(b.name));
  const lateHours = r2(byRequester.reduce((s, g) => s + g.hours, 0));
  return { totalHours: r2(totalHours), lateHours, latePct: totalHours ? Math.round((lateHours / totalHours) * 100) : 0, byRequester };
}

/** "Late" belongs to tasks. A subtask is part of its task, so it takes the task's type, requester and date. */
export function originFor(item: Parameters<typeof resolveOrigin>[0], parent: Parameters<typeof resolveOrigin>[0] | null | undefined, adminName: string) {
  return resolveOrigin(parent ?? item, adminName);
}
