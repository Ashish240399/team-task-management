import { describe, it, expect } from "vitest";
import { workload, crossedThresholds } from "./workload";

describe("workload (dashboard, next 2 weeks)", () => {
  const cal = { workDays: [1, 2, 3, 4, 5], hoursPerDay: 8, leaves: [] };
  it("compares remaining hours with capacity and flags over-allocation", () => {
    const w = workload({
      today: "2026-11-23",
      days: 14,
      holidays: [],
      people: [{ id: "a", name: "Ana", ...cal }, { id: "b", name: "Ben", ...cal, hoursPerDay: 4 }],
      remaining: [{ assigneeId: "a", hours: 30 }, { assigneeId: "b", hours: 30 }, { assigneeId: "b", hours: 20 }],
    });
    expect(w).toEqual([
      { id: "a", name: "Ana", remainingHours: 30, capacityHours: 80, pct: 38, over: false },
      { id: "b", name: "Ben", remainingHours: 50, capacityHours: 40, pct: 125, over: true },
    ]);
  });
});

describe("crossedThresholds (NTF-2: 80% / 100% of estimate)", () => {
  it("reports thresholds crossed by new time", () => {
    expect(crossedThresholds(200, 250, 5)).toEqual([80]); // 4h → 5h of 5h? 250m = 83%
    expect(crossedThresholds(230, 310, 5)).toEqual([80, 100]);
    expect(crossedThresholds(250, 260, 5)).toEqual([]);
    expect(crossedThresholds(0, 600, 0)).toEqual([]);
  });
});
