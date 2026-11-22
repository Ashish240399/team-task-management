import { describe, it, expect } from "vitest";
import { daysLeft } from "./project-card";

const deadline = "2026-11-22T00:00:00.000Z";

describe("daysLeft (BUG-71)", () => {
  it("is due today for the whole deadline date in IST, even before UTC midnight", () => {
    expect(daysLeft(deadline, new Date("2026-11-21T18:31:00Z"))).toBe(0); // 00:01 IST on 22 Nov
    expect(daysLeft(deadline, new Date("2026-11-22T18:29:00Z"))).toBe(0); // 23:59 IST on 22 Nov
  });
  it("counts the day before as 1 left and the day after as 1 late", () => {
    expect(daysLeft(deadline, new Date("2026-11-21T18:29:00Z"))).toBe(1); // 23:59 IST on 21 Nov
    expect(daysLeft(deadline, new Date("2026-11-22T18:31:00Z"))).toBe(-1); // 00:01 IST on 23 Nov
  });
});
