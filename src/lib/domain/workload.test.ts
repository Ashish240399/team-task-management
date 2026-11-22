import { describe, it, expect } from "vitest";
import { workload, crossedThresholds } from "./workload";
import { project } from "./projection";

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
      { id: "a", name: "Ana", remainingHours: 30, capacityHours: 80, pct: 38, over: false, laterHours: 0 },
      { id: "b", name: "Ben", remainingHours: 50, capacityHours: 40, pct: 125, over: true, laterHours: 0 },
    ]);
  });

  it("BUG-05 counts only the hours scheduled inside the two weeks", () => {
    const today = "2026-11-23";
    const { allocation } = project({
      items: [{ id: "t", projectId: "p", assigneeId: "b", status: "todo", priority: "medium", estimateHours: 300, actualHours: 0, queueOrder: 0, createdAt: "2026-11-21", blockedByItemIds: [] }],
      people: [{ id: "b", ...cal }],
      projects: [{ id: "p", startDate: today, deadline: "2027-01-31" }],
      today,
      holidays: [],
      overRemainderPct: 25,
      bufferDays: 1,
    });
    const [w] = workload({ today, days: 14, holidays: [], people: [{ id: "b", name: "Ben", ...cal }], remaining: [{ assigneeId: "b", hours: 300 }], allocation });
    expect(w).toMatchObject({ remainingHours: 80, capacityHours: 80, over: false, laterHours: 220 });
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
