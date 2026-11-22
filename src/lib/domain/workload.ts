import { addDays, capacityBetween, type DateRange, type WorkCalendar } from "./capacity";

export function workload(input: {
  today: string;
  days: number;
  holidays: DateRange[];
  people: (WorkCalendar & { id: string; name: string })[];
  remaining: { assigneeId: string; hours: number }[];
  /** BUG-05: the scheduler's hours per person per day. When given, only hours inside the window count. */
  allocation?: Record<string, Record<string, number>>;
}) {
  const to = addDays(input.today, input.days - 1);
  const r2 = (h: number) => Math.round(h * 100) / 100;
  return input.people.map((p) => {
    const totalHours = r2(input.remaining.filter((r) => r.assigneeId === p.id).reduce((s, r) => s + r.hours, 0));
    const days = input.allocation?.[p.id];
    const remainingHours = input.allocation
      ? r2(Object.entries(days ?? {}).filter(([d]) => d >= input.today && d <= to).reduce((s, [, h]) => s + h, 0))
      : totalHours;
    const capacityHours = capacityBetween(input.today, to, p, input.holidays);
    const pct = capacityHours ? Math.round((remainingHours / capacityHours) * 100) : remainingHours > 0 ? 999 : 0;
    return { id: p.id, name: p.name, remainingHours, capacityHours, pct, over: remainingHours > capacityHours, laterHours: r2(Math.max(0, totalHours - remainingHours)) };
  });
}

export function crossedThresholds(beforeMin: number, afterMin: number, estimateHours: number): (80 | 100)[] {
  if (!(estimateHours > 0)) return [];
  const est = estimateHours * 60;
  return ([80, 100] as const).filter((t) => beforeMin < (est * t) / 100 && afterMin >= (est * t) / 100);
}
