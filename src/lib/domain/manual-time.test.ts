import { describe, it, expect } from "vitest";
import { validateTimeRange } from "./manual-time";

const now = new Date("2026-11-21T12:00:00Z");
const d = (s: string) => new Date(`2026-11-21T${s}:00Z`);
const existing = [{ id: "x", startedAt: d("04:00"), endedAt: d("06:00") }];

describe("validateTimeRange (TMR-8, TMR-9)", () => {
  it("accepts a sensible past range", () => {
    expect(validateTimeRange({ start: d("07:00"), end: d("09:30"), now, existing })).toEqual([]);
  });
  it("needs the end after the start", () => {
    expect(validateTimeRange({ start: d("09:00"), end: d("09:00"), now, existing })).toContain("End time must be after the start time");
  });
  it("rejects the future", () => {
    expect(validateTimeRange({ start: d("11:00"), end: d("13:00"), now, existing })).toContain("You can't log time in the future");
  });
  it("caps one entry at 16 hours", () => {
    expect(validateTimeRange({ start: new Date("2026-11-20T00:00:00Z"), end: d("10:00"), now, existing: [] })).toContain("One entry can't be longer than 16 hours");
  });
  it("rejects overlaps with your other time", () => {
    expect(validateTimeRange({ start: d("05:00"), end: d("07:00"), now, existing })).toContain("This overlaps time you already logged");
  });
  it("ignores the entry being corrected", () => {
    expect(validateTimeRange({ start: d("05:00"), end: d("07:00"), now, existing, ignoreId: "x" })).toEqual([]);
  });
});
