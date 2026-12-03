import "server-only";
import { Types } from "mongoose";
import { cache } from "react";
import { Dependency, Issue, Project, Settings, Submission, TimeLog, User, WorkItem } from "./models";
import { UserError, type CurrentUser } from "./auth";
import { activity, audit, notify } from "./audit";
import { transition, deriveParentStatus, isFinished, STATUS_LABEL, type Action, type Status } from "@/lib/domain/workflow";
import { canQaItem, canViewProject, canViewItem, canWorkOnItem, canTakeItem, isReadOnly } from "@/lib/domain/permissions";
import { validateItemSchedule } from "./sprints";
import { rollupSchedule } from "@/lib/domain/sprints";
import { closeSegment, eveningCheckIn, timerSnapshot } from "@/lib/domain/timer";
import { workDateOf } from "@/lib/domain/time";
import { crossedThresholds } from "@/lib/domain/workload";
import { failSummary, finishTestingGate, fixSummary, qaSkipGate, resubmitGate, type IssueStatus } from "@/lib/domain/issues";
import { validateSubmission, type CommitInput, type ValidCommit } from "@/lib/domain/submission";
import { dependencyTransition, type DepAction } from "@/lib/domain/dependencies";
import { shortSha } from "@/lib/domain/commits";
import { parseBranch } from "@/lib/domain/branch";
import { assertExecution } from "./execution";

const oid = (id: string) => {
  if (!Types.ObjectId.isValid(id)) throw new UserError("Not found.");
  return new Types.ObjectId(id);
};

/** Perf: cached per request — many helpers ask for settings while rendering one page. */
export const getSettings = cache(async () => {
  const s = await Settings.findOne({ key: "global" }).lean();
  return {
    timezone: process.env.APP_TIMEZONE || s?.timezone || "Asia/Kolkata",
    autoPauseHours: s?.autoPauseHours ?? 10,
    deadlineBufferDays: s?.deadlineBufferDays ?? 1,
    overEstimateRemainderPct: s?.overEstimateRemainderPct ?? 25,
    withinEstimateTolerancePct: s?.withinEstimateTolerancePct ?? 10,
    defaultHoursPerDay: s?.defaultHoursPerDay ?? 8,
    defaultWorkDays: s?.defaultWorkDays?.length ? s.defaultWorkDays : [1, 2, 3, 4, 5],
  };
});

export async function loadItem(id: string) {
  const item = await WorkItem.findById(oid(id));
  if (!item) throw new UserError("That item no longer exists.");
  return item;
}

export async function assertCanView(user: CurrentUser, projectId: Types.ObjectId | string) {
  const p = await Project.findById(projectId).lean();
  if (!p || !canViewProject(user, { memberIds: (p.memberIds ?? []).map(String) })) throw new UserError("You don't have access to this project.");
  return p;
}

export async function assertCanViewItem(user: CurrentUser, item: { projectId: Types.ObjectId | string; assigneeId?: Types.ObjectId | null }) {
  const project = await assertCanView(user, item.projectId);
  if (!canViewItem(user, { assigneeId: item.assigneeId?.toString() })) throw new UserError("You don't have access to this task.");
  return project;
}

/** Everyone who has submitted work on these items (BUG-01: they can't QA it). */
export async function developerIdsOf(itemIds: Types.ObjectId[]) {
  const subs = await Submission.find({ workItemId: { $in: itemIds } }, { workItemId: 1, developerId: 1 }).lean();
  const m = new Map<string, string[]>();
  for (const s of subs) {
    const k = s.workItemId.toString();
    const d = s.developerId?.toString();
    if (!d) continue;
    m.set(k, [...new Set([...(m.get(k) ?? []), d])]);
  }
  return m;
}

export async function qaSubject(item: { _id: Types.ObjectId; assigneeId?: Types.ObjectId | null }) {
  return { assigneeId: item.assigneeId?.toString(), developerIds: (await developerIdsOf([item._id])).get(item._id.toString()) ?? [] };
}

const itemHref = (item: { projectId: unknown; _id: unknown }) => `/items/${item._id}`;

function apply(item: { status: string }, action: Action) {
  const r = transition(item.status as Status, action);
  if (!r.ok) throw new UserError(r.error);
  return r.status;
}

async function hasSubtasks(itemId: Types.ObjectId) {
  return !!(await WorkItem.exists({ parentId: itemId, isProposed: false }));
}

/** WF-10: keep a parent task's status in sync with its subtasks. */
export async function recomputeParent(parentId: Types.ObjectId | null | undefined) {
  if (!parentId) return;
  const kids = await WorkItem.find({ parentId, isProposed: false }, { status: 1, plannedStartDate: 1, plannedFinishDate: 1 }).lean();
  if (!kids.length) return;
  const status = deriveParentStatus(kids.map((k) => k.status as Status));
  const { plannedStartDate, plannedFinishDate } = rollupSchedule(kids);
  await WorkItem.updateOne({ _id: parentId }, { status, plannedStartDate, plannedFinishDate, completedAt: isFinished(status) ? new Date() : null });
}

export async function setItemStatus(item: InstanceType<typeof WorkItem>, status: Status) {
  return setStatus(item, status);
}

async function setStatus(item: InstanceType<typeof WorkItem>, status: Status) {
  item.status = status;
  item.completedAt = isFinished(status) ? new Date() : null;
  await item.save();
  await recomputeParent(item.parentId);
}

// ── timer ──────────────────────────────────────────────

async function closeLog(log: InstanceType<typeof TimeLog>, pauseReason?: string, now = new Date(), declineConfirmation = false) {
  const s = await getSettings();
  const eveningExpired = eveningCheckIn(log, now, s.timezone).expired;
  const { pieces, autoPaused } = closeSegment({ startedAt: log.startedAt, confirmedAt: log.confirmedAt, confirmationRequestedAt: log.confirmationRequestedAt, now, cutoffHours: s.autoPauseHours, tz: s.timezone, pauseReason, declineConfirmation });
  const [first, ...rest] = pieces.length ? pieces : [{ startedAt: log.startedAt, endedAt: log.startedAt, workDate: log.workDate, durationMin: 0, pauseReason, needsReview: false }];
  const update = { endedAt: first.endedAt, durationMin: first.durationMin, workDate: first.workDate, pauseReason: declineConfirmation ? "Not working after 10 PM" : eveningExpired ? "Auto-paused: evening confirmation missed" : first.pauseReason ?? null, autoPaused, needsReview: first.needsReview };
  if (eveningExpired || declineConfirmation) {
    // A simultaneous confirmation/pause must win over a stale maintenance read.
    const closed = await TimeLog.findOneAndUpdate({ _id: log._id, endedAt: null, confirmationRequestedAt: log.confirmationRequestedAt, confirmedAt: log.confirmedAt ?? null }, { $set: update }, { new: true });
    if (!closed) return { autoPaused, closed: false };
    Object.assign(log, update);
  } else {
    Object.assign(log, update);
    await log.save();
  }
  const base = log.toObject();
  for (const p of rest) {
    await TimeLog.create({ ...base, _id: undefined, createdAt: undefined, updatedAt: undefined, ...p, pauseReason: p.pauseReason ?? null, autoPaused });
  }
  if (log.kind !== "qa") await estimateAlerts(log.workItemId, pieces.reduce((s, p) => s + p.durationMin, 0));
  return { autoPaused, closed: true };
}

/** NTF-2: tell the assignee and admin when an item reaches 80% / 100% of its estimate. */
async function estimateAlerts(itemId: Types.ObjectId, addedMin: number) {
  const item = await WorkItem.findById(itemId);
  if (!item || !item.estimateHours) return;
  const logs = await TimeLog.find({ workItemId: itemId, kind: { $ne: "qa" }, approvalStatus: "approved", endedAt: { $ne: null } }, { durationMin: 1 }).lean();
  const after = logs.reduce((s, l) => s + l.durationMin, 0);
  const crossed = crossedThresholds(after - addedMin, after, item.estimateHours).filter((t) => !item.estimateNotified.includes(t));
  if (!crossed.length) return;
  const top = Math.max(...crossed);
  item.estimateNotified = [...item.estimateNotified, ...crossed];
  await item.save();
  const admins = (await User.find({ roles: "admin", isActive: true }, { _id: 1 }).lean()).map((a) => a._id.toString());
  await notify([item.assigneeId?.toString(), ...admins], { type: "estimate_threshold", text: `“${item.title}” has used ${top}% of its ${item.estimateHours} h estimate.`, href: itemHref(item) });
}

/** Check the cutoff independently for each running timer (TMR-5). */
async function activeLog(log: InstanceType<typeof TimeLog>, now: Date, s: Awaited<ReturnType<typeof getSettings>>, item?: InstanceType<typeof WorkItem>): Promise<InstanceType<typeof TimeLog> | null> {
  const evening = eveningCheckIn(log, now, s.timezone);
  if (timerSnapshot(log, now, s.autoPauseHours, s.timezone).autoPaused) {
    const result = await closeLog(log, undefined, now);
    if (!result.closed) {
      const latest = await findRunningLog(String(log.userId), String(log.workItemId));
      return latest ? activeLog(latest, now, s, item) : null;
    }
    const task = item ?? await WorkItem.findById(log.workItemId);
    await pauseItemIfIdle(log, task);
    const userId = String(log.userId);
    await audit(userId, "timer", log.workItemId.toString(), "auto_pause", null, { hours: s.autoPauseHours, durationMin: log.durationMin });
    await notify([userId], { type: "timer_auto_paused", text: evening.expired ? `Your timer on "${task?.title}" was auto-paused because you did not confirm you were still working. Time after 10 PM was excluded. Resume the task to work again; the admin can review the time.` : `Your timer on "${task?.title}" was auto-paused after ${s.autoPauseHours} h. The admin will review it.`, href: task ? itemHref(task) : undefined });
    return null;
  }
  if (evening.required && !log.confirmationRequestedAt) {
    const claimed = await TimeLog.findOneAndUpdate({ _id: log._id, endedAt: null, confirmationRequestedAt: null, confirmedAt: log.confirmedAt ?? null }, { $set: { confirmationRequestedAt: now } }, { new: true });
    if (claimed) {
      try {
        const task = item ?? await WorkItem.findById(log.workItemId);
        await notify([String(log.userId)], { type: "timer_confirmation", text: `Are you still working on "${task?.title ?? "your task"}"? Open the app and answer the check-in popup within one hour. Otherwise the timer will pause and time after 10 PM will be excluded.`, href: task ? itemHref(task) : undefined });
      } catch (error) {
        // Retry delivery on the next sweep if the durable notification could not be saved.
        await TimeLog.findOneAndUpdate({ _id: log._id, endedAt: null, confirmationRequestedAt: now }, { $set: { confirmationRequestedAt: null } });
        throw error;
      }
      log.confirmationRequestedAt = now;
    } else {
      const latest = await findRunningLog(String(log.userId), String(log.workItemId));
      return latest ? activeLog(latest, now, s, item) : null;
    }
  }
  return log;
}

/** Only the owner can explicitly confirm a still-live task; page polling never confirms it. */
export async function confirmTimer(user: CurrentUser, itemId: string, stillWorking = true) {
  const log = await getRunningLog(user.id, itemId);
  if (!log) throw new UserError("This timer has stopped. Resume the task to continue working.");
  const item = await loadItem(itemId);
  await assertCanViewItem(user, item);
  await assertExecution(item);
  const now = new Date();
  if (eveningCheckIn(log, now, (await getSettings()).timezone).expired) throw new UserError("This timer has stopped. Resume the task to continue working.");
  if (!stillWorking) {
    if (!log.confirmationRequestedAt) throw new UserError("There is no pending check-in for this timer.");
    const result = await closeLog(log, undefined, now, true);
    if (!result.closed) throw new UserError("The timer changed. Refresh the page and try again.");
    await pauseItemIfIdle(log, item);
    await audit(user.id, "timer", itemId, "decline_working", null, { endedAt: log.endedAt, durationMin: log.durationMin });
    return;
  }
  const confirmed = await TimeLog.findOneAndUpdate({ _id: log._id, userId: oid(user.id), endedAt: null, confirmationRequestedAt: log.confirmationRequestedAt ?? null, confirmedAt: log.confirmedAt ?? null }, { $set: { confirmedAt: now, confirmationRequestedAt: null } }, { new: true });
  if (!confirmed) throw new UserError("The timer changed. Refresh the page and resume the task if needed.");
  await audit(user.id, "timer", itemId, "confirm_working", null, { confirmedAt: now });
}

function runningWorkTimers(workItemId: Types.ObjectId) {
  return { workItemId, endedAt: null, source: "timer", kind: { $ne: "qa" } };
}

async function pauseItemIfIdle(log: InstanceType<typeof TimeLog>, item: InstanceType<typeof WorkItem> | null) {
  if (log.kind === "qa" || item?.status !== "in_progress") return;
  if (!(await TimeLog.exists(runningWorkTimers(item._id)))) await setStatus(item, "paused");
}

async function closeItemTimers(item: InstanceType<typeof WorkItem>, logs: InstanceType<typeof TimeLog>[], reason?: string) {
  if (!logs.length) return;
  const s = await getSettings();
  const now = new Date();
  for (const log of logs) {
    if (await activeLog(log, now, s, item)) await closeLog(log, reason, now);
  }
}

export async function getRunningLogs(userId: string) {
  const logs = await TimeLog.find({ userId: oid(userId), endedAt: null, source: "timer" }).sort({ startedAt: 1, _id: 1 });
  if (!logs.length) return logs;
  const s = await getSettings();
  const now = new Date();
  const running = [];
  for (const log of logs) {
    const active = await activeLog(log, now, s);
    if (active) running.push(active);
  }
  return running;
}

function findRunningLog(userId: string, itemId: string) {
  return TimeLog.findOne({ userId: oid(userId), workItemId: oid(itemId), endedAt: null, source: "timer" });
}

/** Look up one task's timer. The unscoped form supports legacy timer reads. */
export async function getRunningLog(userId: string, itemId?: string) {
  if (itemId === undefined) return (await getRunningLogs(userId))[0] ?? null;
  const log = await findRunningLog(userId, itemId);
  return log ? activeLog(log, new Date(), await getSettings()) : null;
}

/** Stop the selected timer. An unscoped pause is safe only with one live timer. */
export async function stopRunning(user: CurrentUser, pauseReason?: string, itemId?: string) {
  const logs = itemId === undefined ? await getRunningLogs(user.id) : [await getRunningLog(user.id, itemId)];
  if (logs.length > 1) throw new UserError("Choose which task timer to pause.");
  const [log] = logs;
  if (!log) return null;
  await closeLog(log, pauseReason);
  await pauseItemIfIdle(log, await WorkItem.findById(log.workItemId));
  return log;
}

/** A project leaving Active must not keep recording work through an existing timer. */
export async function pauseProjectTimers(projectId: Types.ObjectId | string, actorId: string) {
  const logs = await TimeLog.find({ projectId, endedAt: null, source: "timer" });
  for (const log of logs) {
    await closeLog(log, "Project is no longer Active");
    const item = await WorkItem.findById(log.workItemId);
    if (item && log.kind !== "qa" && item.status === "in_progress") await setStatus(item, "paused");
    await audit(actorId, "timer", String(log.workItemId), "project_pause", null, { projectId, userId: log.userId });
    await notify([String(log.userId)], { type: "timer_auto_paused", text: `Your timer was paused because the project is no longer Active.`, href: item ? itemHref(item) : undefined });
  }
}

async function beginLog(user: CurrentUser, item: InstanceType<typeof WorkItem>, kind: "dev" | "rework" | "qa") {
  const running = await findRunningLog(user.id, String(item._id));
  const s = await getSettings();
  const now = new Date();
  if (running && await activeLog(running, now, s, item)) throw new UserError("Your timer is already running on this item.");
  try {
    await TimeLog.create({
      workItemId: item._id,
      projectId: item.projectId,
      userId: user.id,
      kind,
      startedAt: now,
      workDate: workDateOf(now, s.timezone),
      submissionNumber: kind === "qa" ? item.submissionCount : item.submissionCount + 1,
    });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw new UserError("Your timer is already running on this item.");
    throw error;
  }
}

/** Start / Resume / Start Rework / Resume QA — whichever fits the item's state.
 *  A developer must name their git branch before dev work starts; without one we return needsBranch. */
export async function startTimer(user: CurrentUser, itemId: string, _confirmSwitch = false, branch?: string) {
  void _confirmSwitch;
  const item = await loadItem(itemId);
  await assertCanViewItem(user, item);
  await assertExecution(item);
  if (item.isProposed) throw new UserError("This work is waiting for the admin's approval.");
  if (await hasSubtasks(item._id)) throw new UserError("Track time on the subtasks of this task.");

  if (item.status === "in_qa") {
    if (!canQaItem(user, await qaSubject(item))) throw new UserError("Only eligible QA can resume testing this task.");
    if (!item.qaUserId?.equals(user.id) && !user.isAdmin) throw new UserError("Someone else is testing this item.");
    await beginLog(user, item, "qa");
    return { needsConfirm: false as const };
  }
  const taking = canTakeItem(user, { status: item.status, isProposed: item.isProposed, assigneeId: item.assigneeId?.toString() });
  if (!taking && !canWorkOnItem(user, { assigneeId: item.assigneeId?.toString() })) throw new UserError("Only the assignee can work on this item.");

  const branchBefore = item.branch ?? null;
  if (branch !== undefined) {
    const b = parseBranch(branch);
    if (!b.ok) throw new UserError(b.error);
    item.branch = b.value;
  }
  if (!item.branch) return { needsConfirm: false as const, needsBranch: true as const };
  if (taking) await validateItemSchedule(item.projectId, { sprintId: item.sprintId?.toString(), plannedStartDate: item.plannedStartDate, plannedFinishDate: item.plannedFinishDate, assigneeId: user.id, estimateHours: item.estimateHours });

  const rework = item.status === "qa_failed";
  const next = item.status === "in_progress" ? "in_progress" : apply(item, { type: rework ? "startRework" : "start" });
  const kind = rework || item.qaCycles > 0 ? "rework" : "dev";
  await beginLog(user, item, kind);
  if (taking) {
    item.assigneeId = new Types.ObjectId(user.id);
    await activity(item.id, user.id, "took this unassigned item");
    await audit(user.id, "workItem", item.id, "assign", { assigneeId: null }, { assigneeId: user.id });
  }
  if (rework) item.qaCycles += 1;
  const was = item.status;
  await setStatus(item, next);
  if (was !== next) await activity(item.id, user.id, rework ? "started rework" : was === "todo" ? "started work" : "resumed work");
  if (item.branch !== branchBefore) {
    await activity(item.id, user.id, `set the branch to ${item.branch}`);
    await audit(user.id, "workItem", item.id, "set_branch", { branch: branchBefore }, { branch: item.branch });
  }
  await audit(user.id, "timer", item.id, rework ? "start_rework" : "start", { status: was }, { status: next, kind });
  return { needsConfirm: false as const };
}

/** Change the recorded branch later (assignee or admin). Audited. */
export async function setBranch(user: CurrentUser, itemId: string, branch: string) {
  const item = await loadItem(itemId);
  await assertCanView(user, item.projectId);
  if (!user.isAdmin && !canWorkOnItem(user, { assigneeId: item.assigneeId?.toString() })) throw new UserError("Only the assignee or the admin can change the branch.");
  const b = parseBranch(branch);
  if (!b.ok) throw new UserError(b.error);
  const before = item.branch ?? null;
  if (before === b.value) return;
  item.branch = b.value;
  await item.save();
  await activity(item.id, user.id, `changed the branch to ${b.value}`);
  await audit(user.id, "workItem", item.id, "set_branch", { branch: before }, { branch: b.value });
}

export async function pauseTimer(user: CurrentUser, reason?: string, itemId?: string) {
  const log = await stopRunning(user, reason, itemId);
  if (!log) throw new UserError("No timer is running.");
  await audit(user.id, "timer", log.workItemId.toString(), "pause", null, { reason: reason ?? null, durationMin: log.durationMin });
}

// ── submissions & QA ───────────────────────────────────

export async function markPartial(user: CurrentUser, itemId: string) {
  const item = await loadItem(itemId);
  await assertCanViewItem(user, item);
  await assertExecution(item);
  if (!canWorkOnItem(user, { assigneeId: item.assigneeId?.toString() })) throw new UserError("Only the assignee can mark this task partial.");
  if (await hasSubtasks(item._id)) throw new UserError("Update the individual subtasks of this task.");
  const before = item.status;
  const next = apply(item, { type: "partial" });
  await closeItemTimers(item, await TimeLog.find(runningWorkTimers(item._id)));
  await setStatus(item, next);
  await activity(item.id, user.id, "marked the task partially complete");
  await audit(user.id, "workItem", item.id, "mark_partial", { status: before }, { status: next });
}

export async function completeWork(
  user: CurrentUser,
  itemId: string,
  input: { commits: CommitInput[]; fixDescription?: string; note?: string; qaReady: boolean; branch?: string },
) {
  const item = await loadItem(itemId);
  await assertCanViewItem(user, item);
  await assertExecution(item);
  if (!canWorkOnItem(user, { assigneeId: item.assigneeId?.toString() })) throw new UserError("Only the assignee can mark this complete.");
  // Tasks started before branches were required must name one before they can be submitted.
  const branchBefore = item.branch ?? null;
  if (!item.branch || input.branch !== undefined) {
    const b = parseBranch(input.branch ?? "");
    if (!b.ok) throw new UserError(b.error);
    item.branch = b.value;
  }
  const issueStatuses = (await Issue.find({ workItemId: item._id }, { status: 1 }).lean()).map((i) => i.status as IssueStatus);
  const gate = resubmitGate(issueStatuses);
  if (!gate.ok) throw new UserError(gate.error);
  if (!input.qaReady) {
    const skip = qaSkipGate(item, issueStatuses);
    if (!skip.ok) throw new UserError(skip.error);
  }
  const next = apply(item, { type: "complete", qaReady: input.qaReady });
  const prev = await Submission.find({ workItemId: item._id }, { commits: 1 }).lean();
  const number = item.submissionCount + 1;
  const v = validateSubmission({ number, commits: input.commits, fixDescription: input.fixDescription, usedCommitIds: prev.flatMap((s) => s.commits.map((c: { commitId?: string | null }) => c.commitId ?? "")) });
  if (!v.ok) throw new UserError(v.errors.join(" · "));

  await recordSubmission(user, item, next, { ...input, commits: v.commits });
  if (item.branch !== branchBefore) {
    await activity(item.id, user.id, `set the branch to ${item.branch}`);
    await audit(user.id, "workItem", item.id, "set_branch", { branch: branchBefore }, { branch: item.branch });
  }

  if (input.qaReady) {
    const project = await Project.findById(item.projectId, { memberIds: 1, name: 1 }).lean();
    const qas = await User.find({ _id: { $in: project?.memberIds ?? [] }, roles: "qa", isActive: true }, { _id: 1 }).lean();
    // QA can't test their own submission, so they don't count as this item's tester.
    const testers = qas.map((q) => q._id.toString()).filter((id) => id !== user.id);
    await notify(testers, { type: "ready_for_qa", text: `"${item.title}" is ready for QA (submission #${number}).`, href: itemHref(item) }, item.assigneeId?.toString());
    if (!testers.length) {
      // BUG-41: nobody can pick this up — tell the admin instead of letting it sit in Ready for QA.
      const admins = (await User.find({ roles: "admin", isActive: true }, { _id: 1 }).lean()).map((a) => a._id.toString());
      await notify(admins, { type: "ready_for_qa", text: `"${item.title}" is ready for QA, but ${project?.name ?? "its project"} has no QA tester. Add one to the project.`, href: itemHref(item) });
      return { noQaTester: true };
    }
  }
  return { noQaTester: false };
}

async function recordSubmission(
  user: CurrentUser,
  item: InstanceType<typeof WorkItem>,
  next: Status,
  input: { commits: ValidCommit[]; fixDescription?: string; note?: string; qaReady: boolean },
) {
  const number = item.submissionCount + 1;
  await closeItemTimers(item, await TimeLog.find(runningWorkTimers(item._id)));

  const logs = await TimeLog.find({ workItemId: item._id, submissionNumber: number, kind: { $ne: "qa" }, approvalStatus: "approved" }, { durationMin: 1 }).lean();
  const devHours = logs.reduce((s, l) => s + l.durationMin, 0) / 60;

  await Submission.create({
    workItemId: item._id,
    projectId: item.projectId,
    number,
    developerId: user.id,
    commits: input.commits,
    fixDescription: input.fixDescription?.trim() || null,
    note: input.note?.trim() || null,
    devHoursSinceLast: Math.round(devHours * 100) / 100,
    submittedAt: new Date(),
    qaRequired: input.qaReady,
    qa: { result: input.qaReady ? "pending" : "not_required" },
  });
  item.submissionCount = number;
  const statusBefore = item.status;
  await setStatus(item, next);
  await audit(user.id, "submission", item.id, "submit", { status: statusBefore }, { status: next, number, qaRequired: input.qaReady, commits: input.commits.map((c) => shortSha(c.commitId)) });
  await activity(item.id, user.id, `submitted #${number}${input.commits.length ? ` (${input.commits.map((c) => shortSha(c.commitId)).join(", ")})` : ""}${input.qaReady ? " — ready for QA" : " — no QA needed"}`);
}

/** Resubmit returned work after the last outstanding fix. Individual fixes can be retested earlier. */
export async function submitFixedIssues(user: CurrentUser, item: InstanceType<typeof WorkItem>) {
  const issues = await Issue.find({ workItemId: item._id }, { number: 1, title: 1, status: 1, events: 1 }).sort({ number: 1 }).lean();
  if (!resubmitGate(issues.map((issue) => issue.status as IssueStatus)).ok) return;
  const fixDescription = fixSummary(issues.map((issue) => ({
    number: issue.number, title: issue.title, status: issue.status as IssueStatus,
    lastFixComment: [...issue.events].reverse().find((event) => event.status === "fixed")?.comment ?? undefined,
  })));
  // Start Rework normally counts this cycle. A direct fix has no developer timer.
  if (item.status === "qa_failed") item.qaCycles += 1;
  await recordSubmission(user, item, "ready_for_qa", { commits: [], fixDescription, qaReady: true });
}

/** BUG-41: people newly added to a project hear about items already waiting for QA there. */
export async function notifyWaitingQa(projectId: Types.ObjectId | string, addedUserIds: string[]) {
  if (!addedUserIds.length) return;
  const qas = (await User.find({ _id: { $in: addedUserIds }, roles: "qa", isActive: true }, { _id: 1 }).lean()).map((q) => q._id.toString());
  if (!qas.length) return;
  const waiting = await WorkItem.find({ projectId, status: "ready_for_qa" }, { title: 1, projectId: 1, submissionCount: 1 }).lean();
  if (!waiting.length) return;
  const devs = await developerIdsOf(waiting.map((w) => w._id));
  for (const w of waiting) {
    const to = qas.filter((q) => !(devs.get(w._id.toString()) ?? []).includes(q));
    await notify(to, { type: "ready_for_qa", text: `"${w.title}" is ready for QA (submission #${w.submissionCount}).`, href: itemHref(w) });
  }
}

export async function startQa(user: CurrentUser, itemId: string, _confirmSwitch = false) {
  void _confirmSwitch;
  const item = await loadItem(itemId);
  await assertCanView(user, item.projectId);
  await assertExecution(item);
  const subject = await qaSubject(item);
  if (!canQaItem(user, subject)) {
    throw new UserError(subject.developerIds.includes(user.id) || user.isQa ? "You can't QA an item you developed." : "Only QA can test items.");
  }
  if (item.submissionCount < 1) throw new UserError("Wait for the developer to submit this task before starting QA.");
  const next = apply(item, { type: "startQa" });
  await beginLog(user, item, "qa");
  item.qaUserId = new Types.ObjectId(user.id);
  const qaBefore = item.status;
  await setStatus(item, next);
  await audit(user.id, "qa", item.id, "start_qa", { status: qaBefore }, { status: next, submission: item.submissionCount });
  await activity(item.id, user.id, `started QA on submission #${item.submissionCount}`);
  return { needsConfirm: false as const };
}

type QaTimerItem = { _id: Types.ObjectId; status: string; submissionCount: number; qaUserId?: Types.ObjectId | null };

export async function activeQaTimer(user: CurrentUser, item: QaTimerItem) {
  if (item.status !== "in_qa" || (!user.isAdmin && !item.qaUserId?.equals(user.id))) return null;
  const running = await getRunningLog(user.id, String(item._id));
  return running?.kind === "qa" && running.workItemId.equals(item._id) && running.submissionNumber === item.submissionCount ? running : null;
}

/** Finishing a full testing round requires its assigned tester's live timer. */
export async function assertActiveQaTimer(user: CurrentUser, item: QaTimerItem) {
  const running = await activeQaTimer(user, item);
  if (!running) throw new UserError("Start or resume the QA timer on this task before finishing the testing round.");
  return running;
}

/** QA finishes a test round: Ready for prod when nothing is left to fix, otherwise back to the developer. */
export async function finishTesting(user: CurrentUser, itemId: string) {
  const item = await loadItem(itemId);
  await assertCanViewItem(user, item);
  await assertExecution(item);
  if (!canQaItem(user, await qaSubject(item))) throw new UserError("Only eligible QA can finish testing this task.");
  if (!user.isAdmin && !item.qaUserId?.equals(user.id)) throw new UserError("Only the person testing this task can finish testing.");
  await assertActiveQaTimer(user, item);
  const issues = await Issue.find({ workItemId: item._id }, { number: 1, title: 1, status: 1 }).sort({ number: 1 }).lean();
  const gate = finishTestingGate(issues.map((i) => i.status as IssueStatus));
  if (!gate.ok) throw new UserError(gate.error);
  const reason = gate.clean ? null : failSummary(issues.map((i) => ({ number: i.number, title: i.title, status: i.status as IssueStatus })));
  await recordQaResult(user, item, reason);
  if (gate.clean) {
    const admins = (await User.find({ roles: "admin", isActive: true }, { _id: 1 }).lean()).map((a) => a._id.toString());
    await notify([item.assigneeId?.toString(), ...admins], { type: "qa_passed", text: `“${item.title}” is Ready for prod 🎉`, href: itemHref(item) }, user.id);
  } else {
    await notify([item.assigneeId?.toString()], { type: "qa_failed", text: `“${item.title}” needs fixes — ${reason}`, href: itemHref(item) }, user.id);
  }
  return { clean: gate.clean };
}

/** Finish an authorized, active QA round, including when a reopen ends it early. */
export async function recordQaResult(user: CurrentUser, item: InstanceType<typeof WorkItem>, reason: string | null) {
  const clean = reason === null;
  const result = clean ? "pass" : "fail";
  const next = apply(item, { type: clean ? "qaPass" : "qaFail" });

  const round = { workItemId: item._id, kind: "qa", submissionNumber: item.submissionCount };
  await closeItemTimers(item, await TimeLog.find({ ...round, endedAt: null, source: "timer" }));
  const qaLogs = await TimeLog.find(round, { durationMin: 1 }).lean();
  const qaHours = qaLogs.reduce((s, l) => s + l.durationMin, 0) / 60;

  await Submission.updateOne(
    { workItemId: item._id, number: item.submissionCount },
    { qa: { userId: user.id, result, reason, qaHours: Math.round(qaHours * 100) / 100, at: new Date() } },
  );
  const finishBefore = item.status;
  await setStatus(item, next);
  await audit(user.id, "qa", item.id, clean ? "pass" : "fail", { status: finishBefore }, { status: next, submission: item.submissionCount, reason });
  await activity(item.id, user.id, clean ? `finished testing #${item.submissionCount} — Ready for prod` : `finished testing #${item.submissionCount} — ${reason}`);
}

// ── dependencies ───────────────────────────────────────

export async function raiseDependency(user: CurrentUser, itemId: string, input: { providerId?: string; externalProviderName?: string; description: string; neededBy?: Date | null; keepWorking: boolean }) {
  const item = await loadItem(itemId);
  const project = await assertCanView(user, item.projectId);
  if (item.isProposed) throw new UserError("Wait for admin approval before raising dependencies on this task.");
  if (!canWorkOnItem(user, { assigneeId: item.assigneeId?.toString() })) throw new UserError("You can only raise dependencies on your own items.");
  if (input.providerId === user.id) throw new UserError("Pick someone other than yourself.");
  if (input.providerId && !(project.memberIds ?? []).some((m: Types.ObjectId) => m.equals(input.providerId))) throw new UserError("That person isn't on this project.");
  const provider = input.providerId ? await User.findById(input.providerId, { name: 1, roles: 1 }).lean() : null;
  if (input.providerId && !provider) throw new UserError("That teammate no longer exists.");
  if (provider && isReadOnly({ roles: provider.roles ?? [] })) throw new UserError("Product Managers are read-only. Choose a teammate who can deliver this dependency.");

  const dep = await Dependency.create({
    workItemId: item._id,
    projectId: item.projectId,
    requesterId: user.id,
    providerId: input.providerId,
    externalProviderName: input.externalProviderName,
    description: input.description.trim(),
    neededBy: input.neededBy ?? null,
    keepWorking: input.keepWorking,
    events: [{ status: "open", by: user.id, at: new Date() }],
  });
  if (!input.keepWorking && ["todo", "in_progress", "partial", "paused"].includes(item.status)) {
    await closeItemTimers(item, await TimeLog.find(runningWorkTimers(item._id)), "Other");
    await setStatus(item, "blocked");
  }
  await activity(item.id, user.id, `raised a dependency on ${provider?.name ?? input.externalProviderName}: "${dep.description}"`);
  if (input.providerId) await notify([input.providerId], { type: "dependency_raised", text: `${user.name} needs something from you: "${dep.description}"`, href: itemHref(item) });
  return dep;
}

export async function actOnDependency(user: CurrentUser, depId: string, action: DepAction, note?: string) {
  const dep = await Dependency.findById(oid(depId));
  if (!dep) throw new UserError("That dependency no longer exists.");
  await assertCanView(user, dep.projectId);
  const r = dependencyTransition(
    { status: dep.status as never, requesterId: dep.requesterId.toString(), providerId: dep.providerId?.toString() ?? null },
    action,
    user.id,
    user.isAdmin,
  );
  if (!r.ok) throw new UserError(r.error);
  // BUG-57: a request turned into a task is delivered by finishing that task.
  if (action === "deliver" && dep.providerItemId) {
    const task = await WorkItem.findById(dep.providerItemId, { status: 1 }).lean();
    if (task && !isFinished(task.status as Status)) throw new UserError("Finish the linked task first — delivery follows it.");
  }
  if ((action === "deliver" || action === "reject") && !note?.trim()) {
    throw new UserError(action === "deliver" ? "Add a note about what you delivered." : "Say what's still missing.");
  }
  dep.status = r.status;
  dep.events.push({ status: action === "reject" ? "rejected" : action === "withdraw" ? "withdrawn" : r.status, by: new Types.ObjectId(user.id), at: new Date(), note: note?.trim() });
  await dep.save();

  const item = await WorkItem.findById(dep.workItemId);
  if (!item) return;
  const href = itemHref(item);
  const providerName = dep.externalProviderName ?? user.name;
  if (action === "deliver") await notify([dep.requesterId.toString()], { type: "dependency_delivered", text: `${providerName} delivered: "${note}". Please confirm.`, href }, user.id);
  if (action === "acknowledge") await notify([dep.requesterId.toString()], { type: "dependency_ack", text: `${providerName} is on it: "${dep.description}"`, href }, user.id);
  if (action === "reject" && dep.providerId) await notify([dep.providerId.toString()], { type: "dependency_rejected", text: `${user.name} says it's not done yet: "${note}"`, href });
  if (action === "withdraw" && dep.providerId) await notify([dep.providerId.toString()], { type: "dependency_withdrawn", text: `${user.name} no longer needs: "${dep.description}"`, href }, user.id);
  if (action === "resolve" || action === "withdraw") {
    const stillBlocking = await Dependency.exists({ workItemId: item._id, status: { $ne: "resolved" }, keepWorking: false });
    if (!stillBlocking && item.status === "blocked") {
      await setStatus(item, apply(item, { type: "unblock" }));
      await notify([item.assigneeId?.toString()], { type: "unblocked", text: `"${item.title}" is unblocked. Press Resume to continue.`, href }, user.id);
    }
  }
  await activity(item.id, user.id, `${action === "reject" ? "rejected the delivery of" : action === "withdraw" ? "withdrew the" : `${r.status} the`} dependency "${dep.description}"`);
}

// ── admin overrides ────────────────────────────────────

export async function overrideStatus(user: CurrentUser, itemId: string, status: Status, reason: string) {
  if (!user.isAdmin) throw new UserError("Only the admin can override a status.");
  if (!reason.trim()) throw new UserError("Give a reason for the override.");
  const item = await loadItem(itemId);
  if (["in_progress", "partial", "ready_for_qa", "in_qa", "qa_failed", "done", "ready_for_prod"].includes(status)) await assertExecution(item);
  const before = item.status;
  if (before !== status) {
    const incompatibleKind = status === "in_qa" ? { $ne: "qa" } : status === "in_progress" ? "qa" : undefined;
    await closeItemTimers(item, await TimeLog.find({ workItemId: item._id, source: "timer", endedAt: null, ...(incompatibleKind ? { kind: incompatibleKind } : {}) }));
  }
  await setStatus(item, status);
  await audit(user.id, "workItem", item.id, "status_override", { status: before }, { status, reason });
  await activity(item.id, user.id, `changed status ${STATUS_LABEL[before as Status]} → ${STATUS_LABEL[status]} (${reason})`);
}
