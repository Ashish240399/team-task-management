import { addDays, format } from "date-fns";
import { fromZonedTime } from "date-fns-tz";
import { autoPauseEnd, splitAtMidnight, workDateOf } from "./time";

type ConfirmableTimer = { startedAt: Date; confirmedAt?: Date | null; confirmationRequestedAt?: Date | null };

/** A deliberate start/resume or confirmation after 10 PM counts as late work. */
export function eveningCheckIn(log: ConfirmableTimer, now: Date, tz: string) {
  const lastConfirmed = log.confirmedAt && log.confirmedAt > log.startedAt ? log.confirmedAt : log.startedAt;
  const day = workDateOf(lastConfirmed, tz);
  let cutoff = fromZonedTime(`${day}T22:00:00`, tz);
  if (lastConfirmed >= cutoff) {
    const tomorrow = format(addDays(new Date(`${day}T12:00:00`), 1), "yyyy-MM-dd");
    cutoff = fromZonedTime(`${tomorrow}T22:00:00`, tz);
  }
  const required = now >= cutoff;
  const deadline = log.confirmationRequestedAt ? new Date(log.confirmationRequestedAt.getTime() + 3_600_000) : null;
  return { cutoff, required, deadline, expired: required && !!deadline && now >= deadline };
}

/** The same effective end is used by writes and read-only dashboard/report snapshots. */
export function timerSnapshot(log: ConfirmableTimer, now: Date, cutoffHours: number, tz: string) {
  const capped = autoPauseEnd(log.startedAt, now, cutoffHours);
  const evening = eveningCheckIn(log, now, tz);
  return evening.expired && evening.cutoff < capped.endedAt ? { endedAt: evening.cutoff, autoPaused: true } : capped;
}

export const PAUSE_REASONS = ["Lunch", "Tea / Short break", "Meeting", "Switching task", "End of day", "Other"] as const;
export type PauseReason = (typeof PAUSE_REASONS)[number];

/** Close a running segment: apply the auto-pause cutoff, then split at midnight. */
export function closeSegment(opts: ConfirmableTimer & { now: Date; cutoffHours: number; tz: string; pauseReason?: string; declineConfirmation?: boolean }) {
  const snapshot = timerSnapshot(opts, opts.now, opts.cutoffHours, opts.tz);
  const evening = eveningCheckIn(opts, opts.now, opts.tz);
  const declined = opts.declineConfirmation && evening.required && !!opts.confirmationRequestedAt;
  const endedAt = declined && evening.cutoff < snapshot.endedAt ? evening.cutoff : snapshot.endedAt;
  const autoPaused = snapshot.autoPaused || !!declined;
  const pieces = splitAtMidnight(opts.startedAt, endedAt, opts.tz).map((p, i, all) => ({
    ...p,
    pauseReason: i === all.length - 1 ? (autoPaused ? "Auto-paused" : opts.pauseReason) : undefined,
    needsReview: autoPaused,
  }));
  return { autoPaused, endedAt, pieces };
}
