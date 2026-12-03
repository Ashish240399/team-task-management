import { describe, it, expect } from "vitest";
import { issueTransition, issueCounts, finishTestingGate, resubmitGate, fixSummary, failSummary, lastFixedBy, qaSkipGate, canLogAfterSendBack, ISSUE_LABEL, SEVERITIES } from "./issues";

const dev = { isDev: true, isQa: false };
const qa = { isDev: false, isQa: true };

describe("issueTransition", () => {
  it("developer fixes an open or reopened issue, with a comment", () => {
    expect(issueTransition("open", "fix", dev, "Null check added")).toEqual({ ok: true, status: "fixed" });
    expect(issueTransition("reopened", "fix", dev, "Handled 401 too")).toEqual({ ok: true, status: "fixed" });
    expect(issueTransition("open", "fix", dev, "  ")).toEqual({ ok: false, error: "Say what you changed" });
  });
  it("QA verifies or reopens a fixed issue", () => {
    expect(issueTransition("fixed", "verify", qa)).toEqual({ ok: true, status: "verified" });
    expect(issueTransition("fixed", "reopen", qa, "Still 500 on empty email")).toEqual({ ok: true, status: "reopened" });
    expect(issueTransition("verified", "reopen", qa, "Came back")).toEqual({ ok: true, status: "reopened" });
    expect(issueTransition("fixed", "reopen", qa)).toEqual({ ok: false, error: "Say what's still wrong" });
  });
  it("QA can close an issue as not a bug, with a reason", () => {
    expect(issueTransition("open", "notABug", qa, "Works as designed")).toEqual({ ok: true, status: "not_a_bug" });
    expect(issueTransition("open", "notABug", qa)).toMatchObject({ ok: false });
  });
  it("keeps roles apart: developers can't verify, QA can't mark fixed", () => {
    expect(issueTransition("fixed", "verify", dev)).toEqual({ ok: false, error: "Only QA can mark an issue done." });
    expect(issueTransition("open", "fix", qa, "x")).toEqual({ ok: false, error: "Only the developer can mark an issue fixed." });
  });
  it("rejects moves from the wrong status", () => {
    expect(issueTransition("verified", "fix", dev, "x")).toMatchObject({ ok: false });
    expect(issueTransition("open", "verify", qa)).toMatchObject({ ok: false });
  });
});

describe("counts and gates", () => {
  it("counts each status plus unresolved and awaiting retest", () => {
    expect(issueCounts(["open", "reopened", "fixed", "fixed", "verified", "not_a_bug"])).toEqual({ total: 6, open: 1, reopened: 1, fixed: 2, verified: 1, notABug: 1, unresolved: 2, awaitingRetest: 2 });
  });
  it("Finish testing waits until every fixed issue is retested", () => {
    expect(finishTestingGate(["fixed", "verified"])).toEqual({ ok: false, error: "Retest the fixed issues first (1 waiting)" });
  });
  it("Finish testing is clean only when nothing is unresolved", () => {
    expect(finishTestingGate([])).toEqual({ ok: true, clean: true });
    expect(finishTestingGate(["verified", "not_a_bug"])).toEqual({ ok: true, clean: true });
    expect(finishTestingGate(["open", "verified"])).toEqual({ ok: true, clean: false });
  });
  it("the developer can resubmit only when no issue is unresolved", () => {
    expect(resubmitGate(["fixed", "verified"])).toEqual({ ok: true });
    expect(resubmitGate(["open", "reopened", "fixed"])).toEqual({ ok: false, error: "Fix the open issues first (2 left)" });
  });
});

describe("summaries", () => {
  const issues = [
    { number: 1, title: "500 on wrong password", status: "fixed" as const, lastFixComment: "Return 401" },
    { number: 2, title: "Toast missing", status: "open" as const },
    { number: 3, title: "Typo", status: "verified" as const, lastFixComment: "Fixed copy" },
  ];
  it("prefills the fix description from fixed issues", () => {
    expect(fixSummary(issues)).toBe("#1 500 on wrong password — Return 401");
  });
  it("lists unresolved issues as the fail reason", () => {
    expect(failSummary(issues)).toBe("1 open issue: #2 Toast missing");
  });
  it("BUG-03 an item that failed QA, or has fixes to retest, can't skip QA", () => {
    expect(qaSkipGate({ qaCycles: 0 }, []).ok).toBe(true);
    expect(qaSkipGate({ qaCycles: 0 }, ["verified", "not_a_bug"]).ok).toBe(true);
    expect(qaSkipGate({ qaCycles: 1 }, []).ok).toBe(false);
    expect(qaSkipGate({ qaCycles: 0 }, ["fixed"]).ok).toBe(false);
  });
  it("BUG-39 knows who last marked an issue fixed", () => {
    expect(lastFixedBy([{ status: "open", by: "q" }])).toBeNull();
    expect(lastFixedBy([{ status: "open", by: "q" }, { status: "fixed", by: "d" }, { status: "reopened", by: "q" }, { status: "fixed", by: "a" }])).toBe("a");
  });
  it("has labels and severities", () => {
    expect(ISSUE_LABEL).toEqual({ open: "Open", fixed: "Fixed — retest", verified: "Done", reopened: "Reopened", not_a_bug: "Not a bug" });
    expect(SEVERITIES).toEqual(["low", "medium", "high", "critical"]);
  });
});

describe("QA logs extra issues after sending a task back", () => {
  it("allows a sent-back task and its rework", () => {
    for (const [status, qaCycles] of [["qa_failed", 0], ["in_progress", 1], ["paused", 1], ["partial", 1]] as const) expect(canLogAfterSendBack({ status, qaCycles })).toBe(true);
  });
  it("refuses first-time work, testing, and finished tasks", () => {
    for (const [status, qaCycles] of [["in_progress", 0], ["in_qa", 1], ["ready_for_qa", 1], ["done", 1]] as const) expect(canLogAfterSendBack({ status, qaCycles })).toBe(false);
  });
});
