import { describe, it, expect } from "vitest";
import { formatElapsed, initials, hoursLabel, dayRangeLabel, plural } from "./format";

describe("plural", () => {
  it.each([[0, "task", "0 tasks"], [1, "task", "1 task"], [2, "subtask", "2 subtasks"]] as const)("formats %i %s", (count, noun, expected) => {
    expect(plural(count, noun)).toBe(expected);
  });
});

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
    expect(hoursLabel(1.25)).toBe("1 h 15 m");
    expect(hoursLabel(0.98)).toBe("59 m");
    expect(hoursLabel(11.02)).toBe("11 h 1 m");
    expect(hoursLabel(0)).toBe("0 m");
  });
});

describe("dayRangeLabel (BUG-47)", () => {
  it("formats leave dates like the rest of the app", () => {
    expect(dayRangeLabel("2026-11-24", "2026-11-24")).toBe("24 Nov");
    expect(dayRangeLabel("2026-11-24", "2026-11-26")).toBe("24 Nov → 26 Nov");
  });
});

describe("CSV formatting (BUG-65)", () => {
  it("writes IST times and UI labels", async () => {
    const { csvDateTime, labelOf } = await import("./format");
    expect(csvDateTime("2026-11-21T14:57:50.416Z")).toBe("21 Nov 2026 20:27 IST");
    expect(csvDateTime(null)).toBe("");
    expect(labelOf("medium")).toBe("Medium");
    expect(labelOf("not_required")).toBe("Not required");
  });
});
