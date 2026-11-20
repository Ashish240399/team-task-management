import { describe, it, expect } from "vitest";
import { ganttRange, bar } from "./gantt";

describe("ganttRange", () => {
  it("spans from the earliest of today/project start to the latest of deadline/finishes, plus a day", () => {
    const r = ganttRange({ today: "2026-11-23", startDate: "2026-11-20", deadline: "2026-11-27", finishes: ["2026-11-30", null] });
    expect(r.from).toBe("2026-11-20");
    expect(r.to).toBe("2026-12-01");
    expect(r.days).toHaveLength(12);
  });
});

describe("bar", () => {
  it("positions a bar in whole days, inclusive of the finish day", () => {
    expect(bar("2026-11-20", "2026-11-23", "2026-11-24")).toEqual({ offset: 3, length: 2 });
  });
  it("returns null without dates", () => {
    expect(bar("2026-11-20", null, null)).toBeNull();
  });
});
