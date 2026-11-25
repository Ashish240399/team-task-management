import { describe, expect, it } from "vitest";
import { buildSprintDates, sprintPhases, sprintPhase, developmentRangeError, rollupSchedule, sprintSummary, shiftDevelopmentRange } from "./sprints";
import { sprintSchema } from "@/lib/validation";

const dates = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"];
const custom = { developmentDays: 4, qaDays: 1, deploymentDays: 0 };
describe("custom sprint calendar", () => {
  it("builds five working days and omits deployment for a 4/1/0 allocation", () => {
    expect(buildSprintDates(dates[0], [1, 2, 3, 4, 5], [], 5)).toEqual(dates.slice(0, 5));
    expect(sprintPhases(dates.slice(0, 5), custom)).toEqual({ devStart: dates[0], devEnd: "2026-12-03", qaStart: "2026-12-04", qaEnd: "2026-12-04", deployDate: null, endDate: "2026-12-04" });
    expect(sprintPhase(dates.slice(0, 5), "2026-12-04", custom)).toBe("qa");
    expect(sprintPhase(dates.slice(0, 5), "2026-12-05", custom)).toBe("elapsed");
  });
  it("supports a six-day sprint with multiple deployment days and no QA", () => {
    const allocation = { developmentDays: 4, qaDays: 0, deploymentDays: 2 };
    expect(sprintPhases(dates.slice(0, 6), allocation)).toMatchObject({ qaStart: null, qaEnd: null, deployDate: "2026-12-04", endDate: "2026-12-07" });
    expect(sprintPhase(dates.slice(0, 6), "2026-12-07", allocation)).toBe("deployment");
  });
  it("does not allow scheduling in QA or shifting beyond the target development window", () => {
    expect(developmentRangeError(dates.slice(0, 5), { plannedStartDate: dates[0], plannedFinishDate: "2026-12-04" }, custom)).toMatch(/development/i);
    expect(developmentRangeError(dates.slice(0, 5), { plannedStartDate: dates[0], plannedFinishDate: "2026-12-03" }, custom)).toBeNull();
    expect(() => shiftDevelopmentRange(dates, dates.slice(0, 5), { plannedStartDate: dates[0], plannedFinishDate: dates[5] }, undefined, custom)).toThrow(/development/i);
  });
  it("allows a QA-only sprint but provides no Development window", () => {
    const allocation = { developmentDays: 0, qaDays: 5, deploymentDays: 0 };
    expect(sprintPhases(dates.slice(0, 5), allocation)).toMatchObject({ devStart: null, devEnd: null, qaStart: dates[0] });
    expect(sprintPhase(dates.slice(0, 5), dates[0], allocation)).toBe("qa");
    expect(developmentRangeError(dates.slice(0, 5), { plannedStartDate: dates[0], plannedFinishDate: dates[0] }, allocation)).toBeTruthy();
  });
  it("validates explicit custom allocations while keeping the ten-day default", () => {
    const input = { name: "Short", startDate: dates[0], durationDays: 5, ...custom };
    expect(sprintSchema.parse(input)).toMatchObject(input);
    expect(sprintSchema.safeParse({ name: "Default", startDate: dates[0] }).success).toBe(true);
  });
  it.each([
    { durationDays: 5 }, { durationDays: 5, developmentDays: 4, qaDays: 0, deploymentDays: 0 },
    { durationDays: 5, developmentDays: -1, qaDays: 6, deploymentDays: 0 },
    { durationDays: 5, developmentDays: 3.5, qaDays: 1.5, deploymentDays: 0 },
    { durationDays: 0 }, { durationDays: 5.5 },
    { durationDays: 10, developmentDays: 8, qaDays: 2, deploymentDays: 0 },
  ])("rejects invalid or missing allocations: %j", (allocation) => {
    expect(sprintSchema.safeParse({ name: "Invalid", startDate: dates[0], ...allocation }).success).toBe(false);
  });
  it.each([0, -1, 1.5, NaN, Infinity])("rejects invalid calendar duration %s", (duration) => {
    expect(() => buildSprintDates(dates[0], [1, 2, 3, 4, 5], [], duration)).toThrow();
  });
});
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
