export const ISSUE_STATUSES = ["open", "fixed", "verified", "reopened", "not_a_bug"] as const;
export type IssueStatus = (typeof ISSUE_STATUSES)[number];
export const SEVERITIES = ["low", "medium", "high", "critical"] as const;
export type Severity = (typeof SEVERITIES)[number];
export type IssueAction = "fix" | "verify" | "reopen" | "notABug";

export const ISSUE_LABEL: Record<IssueStatus, string> = {
  open: "Open",
  fixed: "Fixed — retest",
  verified: "Done",
  reopened: "Reopened",
  not_a_bug: "Not a bug",
};

const RULES: Record<IssueAction, { from: IssueStatus[]; to: IssueStatus; role: "dev" | "qa"; comment?: string }> = {
  fix: { from: ["open", "reopened"], to: "fixed", role: "dev", comment: "Say what you changed" },
  verify: { from: ["fixed"], to: "verified", role: "qa" },
  reopen: { from: ["fixed", "verified"], to: "reopened", role: "qa", comment: "Say what's still wrong" },
  notABug: { from: ["open", "reopened", "fixed"], to: "not_a_bug", role: "qa", comment: "Say why it isn't a bug" },
};

/** One issue's life: open → fixed (dev) → verified / reopened (QA) … or not a bug (QA). */
export function issueTransition(status: IssueStatus, action: IssueAction, who: { isDev: boolean; isQa: boolean }, comment?: string) {
  const r = RULES[action];
  if (r.role === "qa" && !who.isQa) return { ok: false as const, error: action === "verify" ? "Only QA can mark an issue done." : "Only QA can do that." };
  if (r.role === "dev" && !who.isDev) return { ok: false as const, error: "Only the developer can mark an issue fixed." };
  if (!r.from.includes(status)) return { ok: false as const, error: `This issue is ${ISSUE_LABEL[status]} — you can't do that now.` };
  if (r.comment && !comment?.trim()) return { ok: false as const, error: r.comment };
  return { ok: true as const, status: r.to };
}

/** QA may add issues to a task they already sent back: while it's QA failed, or being reworked. */
export function canLogAfterSendBack(item: { status: string; qaCycles?: number }) {
  return item.status === "qa_failed" || ((item.qaCycles ?? 0) > 0 && ["in_progress", "paused", "partial"].includes(item.status));
}

/** BUG-39: who last marked this issue fixed — they can't verify their own fix. */
export function lastFixedBy(events: readonly { kind?: string; status?: string | null; by: unknown }[]) {
  const e = [...events].reverse().find((x) => x.status === "fixed");
  return e ? String(e.by) : null;
}

export function issueCounts(statuses: IssueStatus[]) {
  const n = (s: IssueStatus) => statuses.filter((x) => x === s).length;
  const c = { total: statuses.length, open: n("open"), reopened: n("reopened"), fixed: n("fixed"), verified: n("verified"), notABug: n("not_a_bug") };
  return { ...c, unresolved: c.open + c.reopened, awaitingRetest: c.fixed };
}

/** QA can finish a round once every fixed issue is retested; clean = nothing left to fix. */
export function finishTestingGate(statuses: IssueStatus[]) {
  const c = issueCounts(statuses);
  if (c.awaitingRetest) return { ok: false as const, error: `Retest the fixed issues first (${c.awaitingRetest} waiting)` };
  return { ok: true as const, clean: c.unresolved === 0 };
}

export function resubmitGate(statuses: IssueStatus[]) {
  const c = issueCounts(statuses);
  return c.unresolved ? { ok: false as const, error: `Fix the open issues first (${c.unresolved} left)` } : { ok: true as const };
}

/** BUG-03: once an item has failed QA (or has fixes waiting for retest) it must go back to QA. */
export function qaSkipGate(item: { qaCycles: number }, statuses: IssueStatus[]) {
  const c = issueCounts(statuses);
  if (item.qaCycles > 0 || c.awaitingRetest > 0) return { ok: false as const, error: "This item failed QA — it has to go back to QA." };
  return { ok: true as const };
}

type Brief = { number: number; title: string; status: IssueStatus; lastFixComment?: string };

/** Prefill for "what was failing and how did you fix it?" */
export function fixSummary(issues: Brief[]) {
  return issues
    .filter((i) => i.status === "fixed")
    .map((i) => `#${i.number} ${i.title}${i.lastFixComment ? ` — ${i.lastFixComment}` : ""}`)
    .join("\n");
}

/** The QA fail reason recorded on the submission. */
export function failSummary(issues: Brief[]) {
  const open = issues.filter((i) => i.status === "open" || i.status === "reopened");
  return `${open.length} open issue${open.length === 1 ? "" : "s"}: ${open.map((i) => `#${i.number} ${i.title}`).join("; ")}`;
}
