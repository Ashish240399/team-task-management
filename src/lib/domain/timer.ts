import { autoPauseEnd, splitAtMidnight } from "./time";

export const PAUSE_REASONS = ["Lunch", "Tea / Short break", "Meeting", "Switching task", "End of day", "Other"] as const;
export type PauseReason = (typeof PAUSE_REASONS)[number];

/** Close a running segment: apply the auto-pause cutoff, then split at midnight. */
export function closeSegment(opts: { startedAt: Date; now: Date; cutoffHours: number; tz: string; pauseReason?: string }) {
  const { endedAt, autoPaused } = autoPauseEnd(opts.startedAt, opts.now, opts.cutoffHours);
  const pieces = splitAtMidnight(opts.startedAt, endedAt, opts.tz).map((p, i, all) => ({
    ...p,
    pauseReason: i === all.length - 1 ? (autoPaused ? "Auto-paused" : opts.pauseReason) : undefined,
    needsReview: autoPaused,
  }));
  return { autoPaused, endedAt, pieces };
}
