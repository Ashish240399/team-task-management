import { describe, it, expect } from "vitest";
import { transition, deriveParentStatus, isFinished, FINISHED, STATUS_LABEL, type Status } from "./workflow";

const ok = (s: Status) => ({ ok: true, status: s });

describe("transition", () => {
  it("WF-1 Start on To Do → In Progress", () => {
    expect(transition("todo", { type: "start" })).toEqual(ok("in_progress"));
  });
  it("Pause and Resume", () => {
    expect(transition("in_progress", { type: "pause" })).toEqual(ok("paused"));
    expect(transition("paused", { type: "start" })).toEqual(ok("in_progress"));
  });
  it("WF-2 Mark Complete routes to Ready for QA or Done", () => {
    expect(transition("in_progress", { type: "complete", qaReady: true })).toEqual(ok("ready_for_qa"));
    expect(transition("paused", { type: "complete", qaReady: false })).toEqual(ok("done"));
  });
  it("keeps partial work unfinished, resumable and eligible for submission", () => {
    expect(transition("in_progress", { type: "partial" })).toEqual(ok("partial"));
    expect(isFinished("partial")).toBe(false);
    expect(transition("partial", { type: "start" })).toEqual(ok("in_progress"));
    expect(transition("partial", { type: "complete", qaReady: true })).toEqual(ok("ready_for_qa"));
    expect(deriveParentStatus(["partial", "todo"])).toBe("partial");
  });
  it("WF-4..6 QA loop", () => {
    expect(transition("ready_for_qa", { type: "startQa" })).toEqual(ok("in_qa"));
    expect(transition("in_qa", { type: "qaPass" })).toEqual(ok("ready_for_prod"));
    expect(transition("in_qa", { type: "qaFail" })).toEqual(ok("qa_failed"));
  });
  it("can begin a timed regression test after development is finished", () => {
    expect(transition("ready_for_prod", { type: "startQa" })).toEqual(ok("in_qa"));
    expect(transition("done", { type: "startQa" })).toEqual(ok("in_qa"));
    expect(transition("in_progress", { type: "startQa" })).toMatchObject({ ok: false });
    expect(transition("qa_failed", { type: "startQa" })).toMatchObject({ ok: false });
  });
  it("WF-7 Start Rework from QA Failed → In Progress", () => {
    expect(transition("qa_failed", { type: "startRework" })).toEqual(ok("in_progress"));
  });
  it("WF-8 block and unblock (back to paused so the person resumes the timer)", () => {
    expect(transition("in_progress", { type: "block" })).toEqual(ok("blocked"));
    expect(transition("todo", { type: "block" })).toEqual(ok("blocked"));
    expect(transition("blocked", { type: "unblock" })).toEqual(ok("paused"));
  });
  it("rejects invalid moves with a friendly message", () => {
    const r = transition("done", { type: "start" });
    expect(r.ok).toBe(false);
    expect(transition("todo", { type: "qaPass" })).toMatchObject({ ok: false });
    expect(transition("todo", { type: "complete", qaReady: true })).toMatchObject({ ok: false });
    expect(transition("qa_failed", { type: "start" })).toMatchObject({ ok: false });
  });
});

describe("deriveParentStatus (WF-10)", () => {
  it("is Done when every subtask is Done", () => {
    expect(deriveParentStatus(["done", "done"])).toBe("done");
  });
  it("is To Do when nothing has started (or no subtasks)", () => {
    expect(deriveParentStatus(["todo", "todo"])).toBe("todo");
    expect(deriveParentStatus([])).toBe("todo");
  });
  it("is In Progress when any subtask is being worked on", () => {
    expect(deriveParentStatus(["todo", "in_progress", "blocked"])).toBe("in_progress");
    expect(deriveParentStatus(["done", "in_qa"])).toBe("partial");
  });
  it("surfaces Blocked and QA Failed when nothing is moving", () => {
    expect(deriveParentStatus(["todo", "blocked"])).toBe("blocked");
    expect(deriveParentStatus(["done", "qa_failed"])).toBe("partial");
  });
  it("is Partial until the remaining subtask finishes QA", () => {
    expect(deriveParentStatus(["done", "ready_for_qa"])).toBe("partial");
  });
  it("is Partial for a partly done mix", () => {
    expect(deriveParentStatus(["done", "todo"])).toBe("partial");
  });
});

describe("Ready for prod (QA issue lists)", () => {
  it("is labelled and counts as finished, like Done", () => {
    expect(STATUS_LABEL.ready_for_prod).toBe("Ready for prod");
    expect(isFinished("ready_for_prod")).toBe(true);
    expect(isFinished("done")).toBe(true);
    expect(isFinished("in_qa")).toBe(false);
    expect(FINISHED).toEqual(["done", "ready_for_prod"]);
  });
  it("a clean QA finish makes the task Ready for prod", () => {
    expect(transition("in_qa", { type: "qaPass" })).toEqual({ ok: true, status: "ready_for_prod" });
  });
  it("a regression on a Ready-for-prod task sends it back", () => {
    expect(transition("ready_for_prod", { type: "regression" })).toEqual({ ok: true, status: "qa_failed" });
    expect(transition("in_qa", { type: "regression" })).toMatchObject({ ok: false });
  });
  it("parents finish as Ready for prod when any subtask went through QA", () => {
    expect(deriveParentStatus(["done", "ready_for_prod"])).toBe("ready_for_prod");
    expect(deriveParentStatus(["done", "done"])).toBe("done");
    expect(deriveParentStatus(["ready_for_prod", "todo"])).toBe("partial");
  });
});

describe("deriveParentStatus paused (BUG-68)", () => {
  it("shows Paused when the only active-ish subtask is paused", async () => {
    const { deriveParentStatus } = await import("./workflow");
    expect(deriveParentStatus(["paused"])).toBe("paused");
    expect(deriveParentStatus(["paused", "todo", "done"])).toBe("partial");
    expect(deriveParentStatus(["paused", "in_progress"])).toBe("in_progress");
    expect(deriveParentStatus(["paused", "ready_for_qa"])).toBe("in_progress");
  });
});
