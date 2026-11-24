import { describe, expect, it } from "vitest";
import { buildSprintDates, sprintPhases, sprintPhase, developmentRangeError, rollupSchedule, sprintSummary, shiftDevelopmentRange } from "./sprints";

const dates = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"];
describe("sprint calendar", () => {
  it("counts ten working days with six dev, three QA and one deployment", () => {
    expect(buildSprintDates("2026-11-30", [1, 2, 3, 4, 5], [])).toEqual(dates);
    expect(sprintPhases(dates)).toEqual({ devStart: "2026-11-30", devEnd: "2026-12-07", qaStart: "2026-12-08", qaEnd: "2026-12-10", deployDate: "2026-12-11", endDate: "2026-12-11" });
  });
  it("skips shared holidays across a year boundary", () => {
    expect(buildSprintDates("2026-12-28", [1, 2, 3, 4, 5], [{ from: "2027-01-01", to: "2027-01-01" }])).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-11"]);
  });
  it.each(["2026-11-29", "2026-02-30", "bad"])("rejects invalid or non-working start %s", (start) => {
    expect(() => buildSprintDates(start, [1, 2, 3, 4, 5], [])).toThrow();
  });
  it("rejects a holiday start or an empty workweek", () => {
    expect(() => buildSprintDates("2026-11-30", [], [])).toThrow();
    expect(() => buildSprintDates("2026-11-30", [1, 2, 3, 4, 5], [{ from: "2026-11-30", to: "2026-11-30" }])).toThrow();
  });
  it.each([["2026-11-29", "upcoming"], ["2026-11-30", "development"], ["2026-12-07", "development"], ["2026-12-08", "qa"], ["2026-12-10", "qa"], ["2026-12-11", "deployment"], ["2026-12-12", "elapsed"]])("identifies phase on %s", (day, phase) => expect(sprintPhase(dates, day)).toBe(phase));
});

describe("development schedule", () => {
  it("shifts an explicitly rescheduled range by its development working-day positions", () => {
    const next = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25"];
    expect(shiftDevelopmentRange(dates, next, { plannedStartDate: "2026-12-03", plannedFinishDate: "2026-12-07" })).toEqual({ plannedStartDate: "2026-12-17", plannedFinishDate: "2026-12-21" });
  });
  it("accepts an inclusive development range", () => expect(developmentRangeError(dates, { plannedStartDate: "2026-11-30", plannedFinishDate: "2026-12-07" })).toBeNull());
  it.each([
    { plannedStartDate: "2026-12-02", plannedFinishDate: "2026-12-01" },
    { plannedStartDate: "2026-11-30", plannedFinishDate: "2026-12-08" },
    { plannedStartDate: "2026-12-05", plannedFinishDate: "2026-12-07" },
    { plannedStartDate: "2026-11-30", plannedFinishDate: null },
    { plannedStartDate: "2026-02-30", plannedFinishDate: "2026-12-07" },
  ])("rejects a range outside the six working dates: %j", (range) => expect(developmentRangeError(dates, range)).toBeTruthy());
  it("does not treat an unplanned item as committed", () => expect(developmentRangeError(dates, {})).toBeTruthy());
  it("rolls up approved children and marks an incomplete schedule", () => {
    const children = [{ plannedStartDate: "2026-12-01", plannedFinishDate: "2026-12-02" }, { plannedStartDate: "2026-12-03", plannedFinishDate: "2026-12-07" }, { plannedStartDate: "2026-11-30", plannedFinishDate: "2026-12-11", isProposed: true }];
    expect(rollupSchedule(children)).toEqual({ plannedStartDate: "2026-12-01", plannedFinishDate: "2026-12-07", unplannedCount: 0 });
    expect(rollupSchedule([...children, {}])).toEqual({ plannedStartDate: null, plannedFinishDate: null, unplannedCount: 1 });
  });
  it("counts only leaf effort and excludes proposals in sprint progress", () => {
    expect(sprintSummary([{ id: "task", parentId: null, estimateHours: 20, loggedMin: 0, status: "todo" }, { id: "a", parentId: "task", estimateHours: 3, loggedMin: 60, status: "done" }, { id: "b", parentId: "task", estimateHours: 5, loggedMin: 30, status: "todo" }, { id: "p", parentId: "task", estimateHours: 10, loggedMin: 0, status: "todo", isProposed: true }])).toEqual({ taskCount: 1, subtaskCount: 2, estimateHours: 8, loggedMin: 90, progress: 38 });
    expect(sprintSummary([]).progress).toBe(0);
  });
});
