import "server-only";
import { Types } from "mongoose";
import { Issue, User } from "./models";
import { UserError, type CurrentUser } from "./auth";
import { activity, audit, notify } from "./audit";
import { assertActiveQaTimer, assertCanViewItem, finishTesting, loadItem, qaSubject, setItemStatus } from "./work";
import { canQaItem, canWorkOnItem } from "@/lib/domain/permissions";
import { canLogAfterSendBack, finishTestingGate, issueTransition, lastFixedBy, ISSUE_LABEL, type IssueAction, type IssueStatus, type Severity } from "@/lib/domain/issues";
import { isFinished, transition, type Status } from "@/lib/domain/workflow";
import { assertExecution } from "./execution";

const href = (item: { projectId: unknown; _id: unknown }) => `/items/${item._id}`;

async function loadIssue(id: string) {
  if (!Types.ObjectId.isValid(id)) throw new UserError("Issue not found.");
  const issue = await Issue.findById(id);
  if (!issue) throw new UserError("That issue no longer exists.");
  const item = await loadItem(issue.workItemId.toString());
  return { issue, item };
}

/** QA (not on their own work) or the admin logs an issue while testing, or on a Ready-for-prod task (regression). */
export async function createIssue(user: CurrentUser, itemId: string, input: { title: string; description: string; severity: Severity }) {
  const item = await loadItem(itemId);
  await assertCanViewItem(user, item);
  await assertExecution(item);
  const subject = await qaSubject(item);
  if (!canQaItem(user, subject)) {
    throw new UserError(subject.developerIds.includes(user.id) || user.isQa ? "You can't log issues on work you developed." : "Only QA can log issues.");
  }
  const status = item.status as Status;
  // After "Send back to developer", the tester can still add issues they find later (no QA timer then).
  const sentBack = canLogAfterSendBack(item);
  if (status !== "in_qa" && status !== "ready_for_prod" && !sentBack) throw new UserError("Log issues while testing (Start QA first), or on a Ready-for-prod task.");
  if (status === "in_qa" && !user.isAdmin && !item.qaUserId?.equals(user.id)) throw new UserError("Someone else is testing this task.");
  if (sentBack && !user.isAdmin && !item.qaUserId?.equals(user.id)) throw new UserError("Only the person who tested this task can add issues to it.");
  if (!sentBack) await assertActiveQaTimer(user, item);

  const last = await Issue.findOne({ workItemId: item._id }, { number: 1 }).sort({ number: -1 }).lean();
  const number = (last?.number ?? 0) + 1;
  const now = new Date();
  await Issue.create({ workItemId: item._id, projectId: item.projectId, number, ...input, createdBy: user.id, events: [{ kind: "status", status: "open", by: user.id, at: now }] });
  await activity(item.id, user.id, `logged issue #${number}: “${input.title}”`);
  await audit(user.id, "issue", item.id, "create", null, { number, title: input.title, severity: input.severity });

  if (status === "ready_for_prod") {
    const r = transition(status, { type: "regression" });
    if (r.ok) await setItemStatus(item, r.status);
    await activity(item.id, user.id, "reopened the task — regression found after Ready for prod");
    await notify([item.assigneeId?.toString()], { type: "qa_failed", text: `Regression on “${item.title}”: #${number} ${input.title}`, href: href(item) }, user.id);
  } else if (sentBack) {
    await notify([item.assigneeId?.toString()], { type: "issue", text: `Another issue on “${item.title}”: #${number} ${input.title}`, href: href(item) }, user.id);
  } else {
    await notify([item.assigneeId?.toString()], { type: "issue", text: `New ${input.severity} issue on “${item.title}”: #${number} ${input.title}`, href: href(item) }, user.id);
  }
  return number;
}

/** Returns `passed: true` when QA marked the last outstanding issue Done and the round passed. */
export async function actOnIssue(user: CurrentUser, issueId: string, action: IssueAction, comment?: string): Promise<{ passed: boolean }> {
  const { issue, item } = await loadIssue(issueId);
  await assertCanViewItem(user, item);
  await assertExecution(item);
  const isDev = canWorkOnItem(user, { assigneeId: item.assigneeId?.toString() });
  const isQa = canQaItem(user, await qaSubject(item));
  if (action === "fix" && isDev && !["qa_failed", "in_progress", "partial", "paused"].includes(item.status)) throw new UserError("Finish the QA round and return this task for rework before marking issues fixed.");
  if (action === "verify" && lastFixedBy(issue.events) === user.id) throw new UserError("Someone else has to mark your fix done.");
  const r = issueTransition(issue.status as IssueStatus, action, { isDev, isQa }, comment);
  if (!r.ok) throw new UserError(r.error);
  if (action !== "fix") await assertActiveQaTimer(user, item);
  const before = issue.status;
  issue.status = r.status;
  issue.events.push({ kind: "status", status: r.status, by: new Types.ObjectId(user.id), at: new Date(), comment: comment?.trim() || undefined });
  await issue.save();
  await activity(item.id, user.id, `issue #${issue.number} → ${ISSUE_LABEL[r.status]}${comment?.trim() ? `: “${comment.trim()}”` : ""}`);
  if (action === "fix") await notify([issue.createdBy.toString()], { type: "issue_fixed", text: `#${issue.number} “${issue.title}” on “${item.title}” is fixed — please retest.`, href: href(item) }, user.id);
  if (action === "reopen") {
    // BUG-44: a reopened issue on a finished task sends it back so the developer can start rework.
    if (isFinished(item.status as Status)) {
      await setItemStatus(item, "qa_failed");
      await activity(item.id, user.id, `sent the task back — issue #${issue.number} reopened after it was finished`);
    }
    await notify([item.assigneeId?.toString()], { type: "issue_reopened", text: `#${issue.number} “${issue.title}” was reopened: ${comment?.trim()}`, href: href(item) }, user.id);
  }
  await audit(user.id, "issue", issue.id, ({ fix: "fixed", verify: "verified", reopen: "reopened", notABug: "not_a_bug" } as const)[action], { status: before }, { status: r.status, comment: comment?.trim() || null });
  // QA "Done" on the last outstanding issue passes the round: Ready for prod, QA timer closed.
  if (action === "verify" && item.status === "in_qa") {
    const statuses = (await Issue.find({ workItemId: item._id }, { status: 1 }).lean()).map((i) => i.status as IssueStatus);
    const gate = finishTestingGate(statuses);
    if (gate.ok && gate.clean) {
      await finishTesting(user, item._id.toString());
      return { passed: true };
    }
  }
  return { passed: false };
}

export async function commentOnIssue(user: CurrentUser, issueId: string, comment: string) {
  const { issue, item } = await loadIssue(issueId);
  await assertCanViewItem(user, item);
  issue.events.push({ kind: "comment", by: new Types.ObjectId(user.id), at: new Date(), comment: comment.trim() });
  await issue.save();
  const others = [issue.createdBy.toString(), item.assigneeId?.toString()];
  await notify(others, { type: "issue_comment", text: `${user.name} on #${issue.number} “${issue.title}”: ${comment.trim().slice(0, 80)}`, href: href(item) }, user.id);
}

export async function issuesFor(workItemIds: Types.ObjectId[]) {
  return Issue.find({ workItemId: { $in: workItemIds } }).sort({ number: 1 }).lean();
}

export async function userNames(ids: (Types.ObjectId | string)[]) {
  const us = await User.find({ _id: { $in: ids } }, { name: 1 }).lean();
  return new Map(us.map((u) => [u._id.toString(), u.name]));
}

