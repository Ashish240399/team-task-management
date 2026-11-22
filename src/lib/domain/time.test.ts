import { describe, it, expect } from "vitest";
import { workDateOf, splitAtMidnight, autoPauseEnd, formatDuration, minutesBetween } from "./time";

const TZ = "Asia/Kolkata"; // UTC+5:30

describe("workDateOf", () => {
  it("uses IST day boundaries", () => {
    expect(workDateOf(new Date("2026-11-21T18:29:00Z"), TZ)).toBe("2026-11-21"); // 23:59 IST
    expect(workDateOf(new Date("2026-11-21T18:31:00Z"), TZ)).toBe("2026-11-22"); // 00:01 IST
  });
});

describe("splitAtMidnight (TMR-6)", () => {
  it("keeps a same-day segment whole", () => {
    const s = new Date("2026-11-21T04:00:00Z");
    const e = new Date("2026-11-21T06:30:00Z");
    expect(splitAtMidnight(s, e, TZ)).toEqual([{ startedAt: s, endedAt: e, workDate: "2026-11-21", durationMin: 150 }]);
  });
  it("splits a segment that crosses IST midnight", () => {
    const s = new Date("2026-11-21T17:30:00Z"); // 23:00 IST
    const e = new Date("2026-11-21T19:30:00Z"); // 01:00 IST next day
    const mid = new Date("2026-11-21T18:30:00Z");
    expect(splitAtMidnight(s, e, TZ)).toEqual([
      { startedAt: s, endedAt: mid, workDate: "2026-11-21", durationMin: 60 },
      { startedAt: mid, endedAt: e, workDate: "2026-11-22", durationMin: 60 },
    ]);
  });
});

describe("autoPauseEnd (TMR-5)", () => {
  const start = new Date("2026-11-21T03:00:00Z");
  it("does nothing under the cutoff", () => {
    expect(autoPauseEnd(start, new Date("2026-11-21T08:00:00Z"), 10)).toEqual({ endedAt: new Date("2026-11-21T08:00:00Z"), autoPaused: false });
  });
  it("caps at the cutoff and flags it", () => {
    expect(autoPauseEnd(start, new Date("2026-11-21T20:00:00Z"), 10)).toEqual({ endedAt: new Date("2026-11-21T13:00:00Z"), autoPaused: true });
  });
});

describe("formatDuration", () => {
  it.each([
    [0, "0 m"],
    [45, "45 m"],
    [120, "2 h"],
    [400, "6 h 40 m"],
  ])("%i → %s", (min, out) => expect(formatDuration(min)).toBe(out));
});

describe("minutesBetween", () => {
  it("rounds to whole minutes", () => {
    expect(minutesBetween(new Date(0), new Date(89_000))).toBe(1);
    expect(minutesBetween(new Date(0), new Date(91_000))).toBe(2);
  });
});

describe("formatSpan (BUG-55)", () => {
  it("shows <1 m for a seconds-long run and normal durations otherwise", async () => {
    const { formatSpan } = await import("./time");
    expect(formatSpan(0, "2026-11-21T15:39:00Z", "2026-11-21T15:39:23Z")).toBe("<1 m");
    expect(formatSpan(0, "2026-11-21T15:39:00Z", "2026-11-21T15:39:00Z")).toBe("0 m");
    expect(formatSpan(61, "2026-11-21T15:00:00Z", "2026-11-21T16:01:00Z")).toBe("1 h 1 m");
  });
});
