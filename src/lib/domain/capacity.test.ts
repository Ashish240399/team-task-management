import { describe, it, expect } from "vitest";
import { addDays, weekday, capacityOn, inRanges, subtractWorkingDays, capacityBetween } from "./capacity";

const cal = { workDays: [1, 2, 3, 4, 5], hoursPerDay: 8, leaves: [{ from: "2026-11-25", to: "2026-11-26" }] };
const holidays = [{ from: "2026-12-25", to: "2026-12-25" }];

describe("calendar helpers", () => {
  it("adds days across month ends", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-12-01", -1)).toBe("2026-11-30");
  });
  it("knows the weekday (0 = Sunday)", () => {
    expect(weekday("2026-11-22")).toBe(0);
    expect(weekday("2026-11-23")).toBe(1);
  });
  it("checks inclusive ranges", () => {
    expect(inRanges("2026-11-26", cal.leaves)).toBe(true);
    expect(inRanges("2026-11-27", cal.leaves)).toBe(false);
  });
});

describe("capacityOn (USR-3, USR-4)", () => {
  it("gives full hours on a working day", () => {
    expect(capacityOn("2026-11-23", cal, holidays)).toBe(8);
  });
  it("gives 0 on weekends, leave and holidays", () => {
    expect(capacityOn("2026-11-22", cal, holidays)).toBe(0);
    expect(capacityOn("2026-11-25", cal, holidays)).toBe(0);
    expect(capacityOn("2026-12-25", cal, holidays)).toBe(0);
  });
});

describe("capacityBetween", () => {
  it("sums capacity over an inclusive range", () => {
    // Mon 23 – Sun 29 Nov: 5 work days minus 2 leave days = 3 × 8
    expect(capacityBetween("2026-11-23", "2026-11-29", cal, holidays)).toBe(24);
  });
});

describe("subtractWorkingDays", () => {
  it("skips weekends going back", () => {
    expect(subtractWorkingDays("2026-11-30", 1)).toBe("2026-11-27"); // Mon → Fri
    expect(subtractWorkingDays("2026-11-27", 1)).toBe("2026-11-26");
    expect(subtractWorkingDays("2026-11-27", 0)).toBe("2026-11-27");
  });
});
