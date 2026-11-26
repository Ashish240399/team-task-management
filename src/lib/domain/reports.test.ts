import { describe, it, expect } from "vitest";
import { dailyReport, taskTimeReport } from "./reports";

const d = (t: string) => new Date(`2026-11-21T${t}:00Z`);
const seg = (item: string, s: string, e: string, pauseReason?: string, kind = "dev") => ({
  workItemId: item,
  startedAt: d(s),
  endedAt: d(e),
  durationMin: (d(e).getTime() - d(s).getTime()) / 60000,
  pauseReason,
  kind,
});

describe("dailyReport (RPT-1)", () => {
  const logs = [
    seg("B", "07:00", "08:00", "End of day"),
    seg("A", "03:00", "06:00", "Lunch"), // out of order on purpose
    seg("A", "06:45", "06:50", "Tea / Short break"),
    seg("B", "07:10", "07:00".replace("07:00", "07:10")), // zero-length ignored as a break source
  ].filter((l) => l.durationMin > 0);

  const r = dailyReport(logs, 8);

  it("finds first start and last stop", () => {
    expect(r.firstStart).toEqual(d("03:00"));
    expect(r.lastStop).toEqual(d("08:00"));
  });
  it("totals worked time", () => {
    expect(r.workedMin).toBe(180 + 5 + 60);
  });
  it("totals breaks by the pause reason of the segment before the gap", () => {
    expect(r.breakMin).toBe(45 + 10);
    expect(r.breakCount).toBe(2);
    expect(r.breaksByReason).toEqual({ Lunch: 45, "Tea / Short break": 10 });
  });
  it("lists hours per task, biggest first", () => {
    expect(r.perTask).toEqual([
      { workItemId: "A", minutes: 185 },
      { workItemId: "B", minutes: 60 },
    ]);
  });
  it("compares with capacity", () => {
    expect(r.capacityMin).toBe(480);
    expect(r.utilizationPct).toBe(51);
  });
  it("handles an empty day", () => {
    expect(dailyReport([], 8)).toMatchObject({ workedMin: 0, breakMin: 0, firstStart: null, lastStop: null, utilizationPct: 0 });
  });
  it("counts independent task minutes without inventing breaks inside another running task", () => {
    const report = dailyReport([
      seg("A", "09:00", "12:00", "Lunch"),
      seg("B", "10:00", "10:30", "Meeting"),
      seg("C", "11:00", "11:15", "Other"),
    ], 8);
    expect(report).toMatchObject({ workedMin: 225, breakMin: 0, breakCount: 0, breaks: [], firstStart: d("09:00"), lastStop: d("12:00") });
  });
  it("finds gaps after overlapping chains using the reason of the last timer to stop", () => {
    const report = dailyReport([
      seg("D", "13:00", "14:00"),
      seg("B", "09:30", "11:00", "Tea / Short break"),
      seg("A", "09:00", "10:00", "Lunch"),
      seg("C", "10:30", "12:00", "Meeting"),
    ], 8);
    expect(report).toMatchObject({ workedMin: 300, breakMin: 60, breakCount: 1, breaksByReason: { Meeting: 60 }, lastStop: d("14:00") });
    expect(report.breaks).toEqual([{ from: d("12:00"), to: d("13:00"), reason: "Meeting" }]);
  });
});

describe("taskTimeReport (RPT-4)", () => {
  const logs = [
    { ...seg("A", "03:00", "07:00"), submissionNumber: 1 },
    { ...seg("A", "03:00", "05:00", undefined, "qa") },
    { ...seg("A", "08:00", "09:15", undefined, "rework"), startedAt: new Date("2026-11-23T08:00:00Z"), endedAt: new Date("2026-11-23T09:15:00Z"), submissionNumber: 2 },
  ];
  const r = taskTimeReport(logs, 4.5, "Asia/Kolkata");

  it("splits dev / rework / QA", () => {
    expect(r).toMatchObject({ devMin: 240, reworkMin: 75, qaMin: 120 });
  });
  it("compares estimate vs actual (dev + rework)", () => {
    expect(r.estimateMin).toBe(270);
    expect(r.actualMin).toBe(315);
    expect(r.variancePct).toBe(17);
  });
  it("reports the calendar span in days", () => {
    expect(r.calendarDays).toBe(3);
  });
  it("groups time per submission", () => {
    expect(r.perSubmission).toEqual({ 1: 240, 2: 75 });
  });
});
