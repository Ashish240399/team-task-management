import { describe, expect, it } from "vitest";
import { closeSegment, eveningCheckIn, timerSnapshot } from "./timer";

const startedAt = new Date("2026-11-30T14:30:00Z"); // 8 PM IST
const log = { startedAt };
const tz = "Asia/Kolkata";

describe("evening timer confirmation", () => {
  it("requests confirmation at 10 PM in the configured timezone", () => {
    expect(eveningCheckIn(log, new Date("2026-11-30T16:29:59Z"), tz).required).toBe(false);
    expect(eveningCheckIn(log, new Date("2026-11-30T16:30:00Z"), tz)).toMatchObject({ required: true, cutoff: new Date("2026-11-30T16:30:00Z"), expired: false });
  });

  it("allows exactly one hour from the notification before expiring", () => {
    const pending = { ...log, confirmationRequestedAt: new Date("2026-11-30T16:35:00Z") };
    expect(eveningCheckIn(pending, new Date("2026-11-30T17:34:59Z"), tz).expired).toBe(false);
    expect(eveningCheckIn(pending, new Date("2026-11-30T17:35:00Z"), tz).expired).toBe(true);
  });

  it("rolls unanswered time back to 10 PM even when cleanup runs the next day", () => {
    const pending = { ...log, confirmationRequestedAt: new Date("2026-11-30T16:30:00Z") };
    expect(timerSnapshot(pending, new Date("2026-12-01T05:00:00Z"), 24, tz)).toMatchObject({ endedAt: new Date("2026-11-30T16:30:00Z"), autoPaused: true });
  });

  it("keeps confirmed late work running and checks again the following evening", () => {
    const confirmed = { ...log, confirmedAt: new Date("2026-11-30T17:00:00Z") };
    expect(eveningCheckIn(confirmed, new Date("2026-11-30T18:00:00Z"), tz).required).toBe(false);
    expect(eveningCheckIn(confirmed, new Date("2026-12-01T16:30:00Z"), tz).required).toBe(true);
  });

  it.each(["2026-11-30T16:30:00Z", "2026-11-30T17:00:00Z"])("treats an explicit late start at %s as confirmation", start => {
    expect(eveningCheckIn({ startedAt: new Date(start) }, new Date("2026-11-30T18:00:00Z"), tz).required).toBe(false);
  });

  it("keeps the existing maximum-duration cutoff when it is earlier", () => {
    expect(timerSnapshot({ ...log, confirmationRequestedAt: new Date("2026-11-30T16:30:00Z") }, new Date("2026-11-30T18:00:00Z"), 1, tz)).toMatchObject({ endedAt: new Date("2026-11-30T15:30:00Z"), autoPaused: true });
  });

  it("does not expire an undelivered reminder", () => {
    expect(eveningCheckIn(log, new Date("2026-12-01T05:00:00Z"), tz)).toMatchObject({ required: true, expired: false });
  });

  it("excludes the response window when the owner says they are no longer working", () => {
    const result = closeSegment({ ...log, confirmationRequestedAt: new Date("2026-11-30T16:30:00Z"), now: new Date("2026-11-30T17:00:00Z"), cutoffHours: 10, tz, declineConfirmation: true });
    expect(result).toMatchObject({ endedAt: new Date("2026-11-30T16:30:00Z"), autoPaused: true, pieces: [{ durationMin: 120, needsReview: true }] });
  });
});
