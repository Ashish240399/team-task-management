import { describe, it, expect } from "vitest";
import { availableActions } from "./item-actions-logic";

const dev = { work: true, qa: false, recordQa: false };
const base = { hasSubtasks: false, isProposed: false };
it("requires resuming the QA timer before issue or result actions", () => {
  expect(availableActions({ ...base, status: "in_qa" }, { work: false, qa: false, recordQa: true }, false)).toEqual(["resumeQa"]);
});

describe("availableActions", () => {
  it("To Do → Start (primary) and Raise dependency", () => {
    expect(availableActions({ ...base, status: "todo" }, dev, false)).toEqual(["start", "raiseDependency"]);
  });
  it("running → Pause, Complete, Raise dependency", () => {
    expect(availableActions({ ...base, status: "in_progress" }, dev, true)).toEqual(["pause", "complete", "partial", "raiseDependency"]);
  });
  it("paused → Resume, Complete, Raise dependency", () => {
    expect(availableActions({ ...base, status: "paused" }, dev, false)).toEqual(["resume", "complete", "partial", "raiseDependency"]);
  });
  it("in progress but timer elsewhere → Resume first", () => {
    expect(availableActions({ ...base, status: "in_progress" }, dev, false)[0]).toBe("resume");
  });
  it("QA failed → Start rework", () => {
    expect(availableActions({ ...base, status: "qa_failed" }, dev, false)).toEqual(["startRework"]);
  });
  it("QA can start testing a ready item", () => {
    expect(availableActions({ ...base, status: "ready_for_qa" }, { work: false, qa: true, recordQa: false }, false)).toEqual(["startQa"]);
  });
  it("tester logs issues and finishes testing, and can pause or resume the QA timer", () => {
    const can = { work: false, qa: false, recordQa: true };
    expect(availableActions({ ...base, status: "in_qa" }, can, true)).toEqual(["logIssue", "qaDone", "pause"]);
    expect(availableActions({ ...base, status: "in_qa" }, can, false)).toEqual(["resumeQa"]);
  });
  it("Ready for prod has no work actions (regressions are logged from the Issues tab)", () => {
    expect(availableActions({ ...base, status: "ready_for_prod" }, dev, false)).toEqual([]);
  });
  it("non-assignees get no work actions", () => {
    expect(availableActions({ ...base, status: "todo" }, { work: false, qa: false, recordQa: false }, false)).toEqual([]);
  });
  it("parents with subtasks and proposed items get none", () => {
    expect(availableActions({ ...base, hasSubtasks: true, status: "todo" }, dev, false)).toEqual([]);
    expect(availableActions({ ...base, isProposed: true, status: "todo" }, dev, false)).toEqual([]);
  });
});

describe("BUG-11 Need something only where it can work", () => {
  it("hides Need something when the user can't raise a dependency (admin on someone else's item)", () => {
    expect(availableActions({ status: "todo" }, { work: true, qa: false, recordQa: false, raise: false }, false)).toEqual(["start"]);
    expect(availableActions({ status: "todo" }, { work: true, qa: false, recordQa: false, raise: true }, false)).toEqual(["start", "raiseDependency"]);
  });
});

describe("QA Done / Send back to developer", () => {
  const can = { work: false, qa: false, recordQa: true };
  const qaItem = { status: "in_qa" as const };
  it("no issues → Done", () => {
    expect(availableActions(qaItem, can, true, { unresolved: 0, awaitingRetest: 0 })).toEqual(["logIssue", "qaDone", "pause"]);
  });
  it("open issues → Send back to developer", () => {
    expect(availableActions(qaItem, can, true, { unresolved: 2, awaitingRetest: 0 })).toEqual(["logIssue", "sendBack", "pause"]);
  });
  it("open issues plus fixes awaiting retest → retest first, no Send back yet", () => {
    expect(availableActions(qaItem, can, true, { unresolved: 1, awaitingRetest: 1 })).toEqual(["logIssue", "pause"]);
  });
  it("only retests left → neither (QA marks those issues Done or Reopen)", () => {
    expect(availableActions(qaItem, can, true, { unresolved: 0, awaitingRetest: 1 })).toEqual(["logIssue", "pause"]);
  });
});
