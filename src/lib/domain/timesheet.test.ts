import { describe, it, expect } from "vitest";
import { buildTimesheet } from "./timesheet";

const cal = { workDays: [1, 2, 3, 4, 5], hoursPerDay: 8, leaves: [] };

describe("buildTimesheet (RPT-3)", () => {
  const ts = buildTimesheet({
    from: "2026-11-23",
    to: "2026-11-29",
    today: "2026-11-26",
    holidays: [],
    people: [{ id: "a", name: "Ana", ...cal }, { id: "b", name: "Ben", ...cal }],
    logs: [
      { userId: "a", workDate: "2026-11-23", durationMin: 480 },
      { userId: "a", workDate: "2026-11-24", durationMin: 200 },
      { userId: "a", workDate: "2026-11-24", durationMin: 100 },
      { userId: "b", workDate: "2026-11-28", durationMin: 60 },
    ],
  });

  it("lists every day in the range", () => {
    expect(ts.days).toHaveLength(7);
    expect(ts.days[0]).toBe("2026-11-23");
  });
  it("sums minutes per person per day", () => {
    expect(ts.rows[0].cells[1]).toMatchObject({ date: "2026-11-24", minutes: 300 });
    expect(ts.rows[0].totalMin).toBe(780);
  });
  it("highlights short past working days, not weekends or future days", () => {
    const a = ts.rows[0].cells;
    expect(a[0].short).toBe(false); // full day
    expect(a[1].short).toBe(true); // 5h of 8h
    expect(a[2].short).toBe(true); // nothing on Wed (past)
    expect(a[4].short).toBe(false); // Fri is in the future
    expect(a[5].short).toBe(false); // Sat
  });
  it("totals per day and capacity per person", () => {
    expect(ts.dayTotals[5]).toBe(60);
    expect(ts.rows[1].capacityMin).toBe(5 * 480);
  });
});
