import { describe, it, expect } from "vitest";
import { formatElapsed, initials, hoursLabel } from "./format";

describe("formatElapsed", () => {
  it.each([
    [0, "0:00"],
    [65_000, "1:05"],
    [3_909_000, "1:05:09"],
  ])("%i ms → %s", (ms, out) => expect(formatElapsed(ms)).toBe(out));
});

describe("initials", () => {
  it("takes up to two initials", () => {
    expect(initials("Ravi Kumar Sharma")).toBe("RK");
    expect(initials("priya")).toBe("P");
  });
});

describe("hoursLabel", () => {
  it("shows hours without trailing zeros", () => {
    expect(hoursLabel(6)).toBe("6 h");
    expect(hoursLabel(1.25)).toBe("1.25 h");
  });
});
