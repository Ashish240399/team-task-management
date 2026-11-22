import { addDays, capacityOn, type DateRange, type WorkCalendar } from "./capacity";

/** RPT-3: people × days grid of worked minutes; short past working days flagged. */
export function buildTimesheet(input: {
  from: string;
  to: string;
  today: string;
  holidays: DateRange[];
  /** joinedOn (YYYY-MM-DD): days before the account existed have no capacity (BUG-29). */
  people: (WorkCalendar & { id: string; name: string; joinedOn?: string })[];
  logs: { userId: string; workDate: string; durationMin: number }[];
}) {
  const days: string[] = [];
  for (let d = input.from; d <= input.to; d = addDays(d, 1)) days.push(d);
  const sums = new Map<string, number>();
  for (const l of input.logs) sums.set(`${l.userId}|${l.workDate}`, (sums.get(`${l.userId}|${l.workDate}`) ?? 0) + l.durationMin);

  const rows = input.people.map((p) => {
    const cells = days.map((date) => {
      const minutes = sums.get(`${p.id}|${date}`) ?? 0;
      const capacityMin = p.joinedOn && date < p.joinedOn ? 0 : capacityOn(date, p, input.holidays) * 60;
      return { date, minutes, capacityMin, short: capacityMin > 0 && date < input.today && minutes < capacityMin };
    });
    return {
      userId: p.id,
      name: p.name,
      cells,
      totalMin: cells.reduce((s, c) => s + c.minutes, 0),
      capacityMin: cells.reduce((s, c) => s + c.capacityMin, 0),
    };
  });
  const dayTotals = days.map((_, i) => rows.reduce((s, r) => s + r.cells[i].minutes, 0));
  return { days, rows, dayTotals, grandTotal: dayTotals.reduce((a, b) => a + b, 0) };
}
