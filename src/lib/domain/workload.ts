import { addDays, capacityBetween, type DateRange, type WorkCalendar } from "./capacity";

export function workload(input: {
  today: string;
  days: number;
  holidays: DateRange[];
  people: (WorkCalendar & { id: string; name: string })[];
  remaining: { assigneeId: string; hours: number }[];
}) {
  const to = addDays(input.today, input.days - 1);
  return input.people.map((p) => {
    const remainingHours = Math.round(input.remaining.filter((r) => r.assigneeId === p.id).reduce((s, r) => s + r.hours, 0) * 100) / 100;
    const capacityHours = capacityBetween(input.today, to, p, input.holidays);
    const pct = capacityHours ? Math.round((remainingHours / capacityHours) * 100) : remainingHours > 0 ? 999 : 0;
    return { id: p.id, name: p.name, remainingHours, capacityHours, pct, over: remainingHours > capacityHours };
  });
}

export function crossedThresholds(beforeMin: number, afterMin: number, estimateHours: number): (80 | 100)[] {
  if (!(estimateHours > 0)) return [];
  const est = estimateHours * 60;
  return ([80, 100] as const).filter((t) => beforeMin < (est * t) / 100 && afterMin >= (est * t) / 100);
}
