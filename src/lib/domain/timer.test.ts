import { describe, it, expect } from "vitest";
import { closeSegment } from "./timer";

describe("closeSegment", () => {
  it("splits at midnight and keeps the pause reason on the last piece", () => {
    const r = closeSegment({ startedAt: new Date("2026-11-21T17:30:00Z"), now: new Date("2026-11-21T19:30:00Z"), cutoffHours: 10, tz: "Asia/Kolkata", pauseReason: "End of day" });
    expect(r.autoPaused).toBe(false);
    expect(r.pieces.map((p) => [p.workDate, p.durationMin, p.pauseReason ?? null])).toEqual([
      ["2026-11-21", 60, null],
      ["2026-11-22", 60, "End of day"],
    ]);
  });
  it("auto-pauses at the cutoff and marks every piece for review", () => {
    const r = closeSegment({ startedAt: new Date("2026-11-21T03:00:00Z"), now: new Date("2026-11-22T03:00:00Z"), cutoffHours: 10, tz: "Asia/Kolkata" });
    expect(r.autoPaused).toBe(true);
    expect(r.pieces).toHaveLength(1);
    expect(r.pieces[0]).toMatchObject({ durationMin: 600, needsReview: true });
  });
});
