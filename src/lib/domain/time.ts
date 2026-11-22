import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { addDays, parseISO } from "date-fns";

export const DEFAULT_TZ = "Asia/Kolkata";

export function minutesBetween(a: Date, b: Date) {
  return Math.round((b.getTime() - a.getTime()) / 60000);
}

/** The calendar day (YYYY-MM-DD) of an instant in the app timezone. */
export function workDateOf(at: Date, tz = DEFAULT_TZ): string {
  return formatInTimeZone(at, tz, "yyyy-MM-dd");
}

/** UTC instant of midnight that starts `workDate` in `tz`. */
export function startOfWorkDate(workDate: string, tz = DEFAULT_TZ): Date {
  return fromZonedTime(`${workDate}T00:00:00`, tz);
}

export type Piece = { startedAt: Date; endedAt: Date; workDate: string; durationMin: number };

/** TMR-6: split a segment at each local midnight so every day's total is right. */
export function splitAtMidnight(start: Date, end: Date, tz = DEFAULT_TZ): Piece[] {
  const out: Piece[] = [];
  let cur = start;
  while (cur < end) {
    const day = workDateOf(cur, tz);
    const nextMidnight = startOfWorkDate(formatInTimeZone(addDays(parseISO(day), 1), "UTC", "yyyy-MM-dd"), tz);
    const pieceEnd = nextMidnight < end ? nextMidnight : end;
    out.push({ startedAt: cur, endedAt: pieceEnd, workDate: day, durationMin: minutesBetween(cur, pieceEnd) });
    cur = pieceEnd;
  }
  return out;
}

/** TMR-5: a timer running past the cutoff is stopped at the cutoff. */
export function autoPauseEnd(startedAt: Date, now: Date, cutoffHours: number) {
  const cap = new Date(startedAt.getTime() + cutoffHours * 3_600_000);
  return now > cap ? { endedAt: cap, autoPaused: true } : { endedAt: now, autoPaused: false };
}

export function formatDuration(totalMin: number): string {
  const m = Math.max(0, Math.round(totalMin));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r} m`;
  return r === 0 ? `${h} h` : `${h} h ${r} m`;
}

/** BUG-55: a closed segment's length; seconds-long runs read "<1 m" instead of "0 m". */
export function formatSpan(durationMin: number, startedAt: string | Date, endedAt: string | Date): string {
  if (Math.round(durationMin) === 0 && new Date(endedAt).getTime() > new Date(startedAt).getTime()) return "<1 m";
  return formatDuration(durationMin);
}
