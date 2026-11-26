import { workDateOf, DEFAULT_TZ } from "./time";

export type LogLike = {
  workItemId: string;
  startedAt: Date;
  endedAt: Date;
  durationMin: number;
  pauseReason?: string | null;
  kind?: string;
  submissionNumber?: number | null;
};

/** RPT-1: one person's day. */
export function dailyReport(logs: LogLike[], capacityHours: number) {
  const sorted = [...logs].sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
  const capacityMin = Math.round(capacityHours * 60);
  const workedMin = sorted.reduce((s, l) => s + l.durationMin, 0);

  const breaksByReason: Record<string, number> = {};
  let breakMin = 0;
  let breakCount = 0;
  const breaks: { from: Date; to: Date; reason: string }[] = [];
  // Task time stays additive; breaks are gaps in the union of all occupied time.
  let lastToStop = sorted[0];
  for (const log of sorted.slice(1)) {
    const gap = Math.round((log.startedAt.getTime() - lastToStop.endedAt.getTime()) / 60000);
    if (gap > 0) {
      const reason = lastToStop.pauseReason || "Other";
      breaksByReason[reason] = (breaksByReason[reason] ?? 0) + gap;
      breakMin += gap;
      breakCount++;
      breaks.push({ from: lastToStop.endedAt, to: log.startedAt, reason });
    }
    if (log.endedAt > lastToStop.endedAt) lastToStop = log;
  }

  const per = new Map<string, number>();
  for (const l of sorted) per.set(l.workItemId, (per.get(l.workItemId) ?? 0) + l.durationMin);
  const perTask = [...per.entries()].map(([workItemId, minutes]) => ({ workItemId, minutes })).sort((a, b) => b.minutes - a.minutes);

  return {
    firstStart: sorted[0]?.startedAt ?? null,
    lastStop: lastToStop?.endedAt ?? null,
    workedMin,
    breakMin,
    breakCount,
    breaksByReason,
    breaks,
    perTask,
    capacityMin,
    utilizationPct: capacityMin ? Math.round((workedMin / capacityMin) * 100) : 0,
  };
}

/** RPT-4: one item's time. Actual = dev + rework (QA time is the tester's). */
export function taskTimeReport(logs: LogLike[], estimateHours: number, tz = DEFAULT_TZ) {
  const sum = (k: string) => logs.filter((l) => (l.kind ?? "dev") === k).reduce((s, l) => s + l.durationMin, 0);
  const devMin = sum("dev");
  const reworkMin = sum("rework");
  const qaMin = sum("qa");
  const estimateMin = Math.round(estimateHours * 60);
  const actualMin = devMin + reworkMin;

  const perSubmission: Record<number, number> = {};
  for (const l of logs) {
    if (l.kind === "qa" || l.submissionNumber == null) continue;
    perSubmission[l.submissionNumber] = (perSubmission[l.submissionNumber] ?? 0) + l.durationMin;
  }

  let calendarDays = 0;
  if (logs.length) {
    const first = workDateOf(new Date(Math.min(...logs.map((l) => l.startedAt.getTime()))), tz);
    const last = workDateOf(new Date(Math.max(...logs.map((l) => l.endedAt.getTime()))), tz);
    calendarDays = Math.round((Date.parse(last) - Date.parse(first)) / 86_400_000) + 1;
  }

  return {
    devMin,
    reworkMin,
    qaMin,
    estimateMin,
    actualMin,
    variancePct: estimateMin ? Math.round(((actualMin - estimateMin) / estimateMin) * 100) : 0,
    calendarDays,
    perSubmission,
  };
}
