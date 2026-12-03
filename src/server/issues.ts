import "server-only";
import { Types } from "mongoose";
import { Issue, User } from "./models";
import { UserError, type CurrentUser } from "./auth";
import { activity, audit, notify } from "./audit";
import { activeQaTimer, assertCanViewItem, finishTesting, loadItem, qaSubject, recordQaResult, setItemStatus, submitFixedIssues } from "./work";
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

/** An issue can be reported independently of the task’s testing round. */
export async function createIssue(user: CurrentUser, itemId: string, input: { title: string; description: string; severity: Severity }) {
  const item = await loadItem(itemId);
  await assertCanViewItem(user, item);
  await assertExecution(item);
  const subject = await qaSubject(item);
  if (!canQaItem(user, subject)) {
    throw new UserError(subject.developerIds.includes(user.id) || user.isQa ? "You can't log issues on work you developed." : "Only QA can log issues.");
  }
  const status = item.status as Status;
  const last = await Issue.findOne({ workItemId: item._id }, { number: 1 }).sort({ number: -1 }).lean();
  const number = (last?.number ?? 0) + 1;
  const now = new Date();
  await Issue.create({ workItemId: item._id, projectId: item.projectId, number, ...input, createdBy: user.id, events: [{ kind: "status", status: "open", by: user.id, at: now }] });
  await activity(item.id, user.id, `logged issue #${number}: “${input.title}”`);
  await audit(user.id, "issue", item.id, "create", null, { number, title: input.title, severity: input.severity });

  if (isFinished(status)) {
    const r = transition(status, { type: "regression" });
    if (r.ok) await setItemStatus(item, r.status);
    await activity(item.id, user.id, "reopened the task after finding a regression");
    await notify([item.assigneeId?.toString()], { type: "qa_failed", text: `Regression on “${item.title}”: #${number} ${input.title}`, href: href(item) }, user.id);
  } else if (canLogAfterSendBack(item)) {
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
  if (action === "verify" && lastFixedBy(issue.events) === user.id) throw new UserError("Someone else has to mark your fix done.");
  const r = issueTransition(issue.status as IssueStatus, action, { isDev, isQa }, comment);
  if (!r.ok) throw new UserError(r.error);
  const before = issue.status;
  issue.status = r.status;
  issue.events.push({ kind: "status", status: r.status, by: new Types.ObjectId(user.id), at: new Date(), comment: comment?.trim() || undefined });
  await issue.save();
  await activity(item.id, user.id, `issue #${issue.number} → ${ISSUE_LABEL[r.status]}${comment?.trim() ? `: “${comment.trim()}”` : ""}`);
  const issueHref = `${href(item)}?tab=issues#issue-${issue.id}`;
  if (action === "fix") {
    // A fix on work still being developed must not submit the developer's whole task.
    if (canLogAfterSendBack(item)) {
      await submitFixedIssues(user, item);
    }
    const reopenedBy = before === "reopened" ? [...issue.events].reverse().find(event => event.status === "reopened")?.by?.toString() : undefined;
    await notify([issue.createdBy.toString(), item.qaUserId?.toString(), reopenedBy], { type: "issue_fixed", text: `#${issue.number} “${issue.title}” on “${item.title}” is fixed. Ready for QA to retest.`, href: issueHref }, user.id);
  }
  if (action === "reopen") {
    if (item.status === "in_qa" || item.status === "ready_for_qa") {
      await recordQaResult(user, item, `Reopened #${issue.number} ${issue.title}: ${comment?.trim()}`);
    } else if (isFinished(item.status)) {
      await setItemStatus(item, "qa_failed");
    }
    await notify([item.assigneeId?.toString()], { type: "issue_reopened", text: `#${issue.number} “${issue.title}” was reopened: ${comment?.trim()}`, href: issueHref }, user.id);
  }
  await audit(user.id, "issue", issue.id, ({ fix: "fixed", verify: "verified", reopen: "reopened", notABug: "not_a_bug" } as const)[action], { status: before }, { status: r.status, comment: comment?.trim() || null });
  // QA "Done" on the last outstanding issue passes the round: Ready for prod, QA timer closed.
  if (action === "verify" && item.status === "in_qa") {
    const statuses = (await Issue.find({ workItemId: item._id }, { status: 1 }).lean()).map((i) => i.status as IssueStatus);
    const gate = finishTestingGate(statuses);
    if (gate.ok && gate.clean && await activeQaTimer(user, item)) {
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

