/** Calendar maths on plain YYYY-MM-DD strings (the app's local day), so timezones never leak in. */
export type DateRange = { from: string; to: string };
export type WorkCalendar = { workDays: number[]; hoursPerDay: number; leaves: DateRange[] };

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

export const inRanges = (date: string, ranges: DateRange[]) => ranges.some((r) => date >= r.from && date <= r.to);

/** USR-3/USR-4: a person's hours on a day, minus weekends, leave and holidays. */
export function capacityOn(date: string, cal: WorkCalendar, holidays: DateRange[]): number {
  if (!cal.workDays.includes(weekday(date))) return 0;
  if (inRanges(date, holidays) || inRanges(date, cal.leaves)) return 0;
  return cal.hoursPerDay;
}

export function capacityBetween(from: string, to: string, cal: WorkCalendar, holidays: DateRange[]): number {
  let total = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) total += capacityOn(d, cal, holidays);
  return total;
}

/** Go back n Mon–Fri working days. */
export function subtractWorkingDays(date: string, n: number): string {
  let d = date;
  let left = n;
  while (left > 0) {
    d = addDays(d, -1);
    const w = weekday(d);
    if (w !== 0 && w !== 6) left--;
  }
  return d;
}

export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}
