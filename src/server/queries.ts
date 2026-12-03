import "server-only";
import { fromZonedTime } from "date-fns-tz";
import { canViewAll, isReadOnly } from "@/lib/domain/permissions";
import { FINISHED, deriveParentStatus, isFinished } from "@/lib/domain/workflow";
import { Types } from "mongoose";
import { connectDb } from "./db";
import { Activity, ChangeRequest, Comment, Dependency, Issue, Leave, Notification, Project, Sprint, Submission, TimeCorrection, TimeLog, User, WorkItem } from "./models";
import { issueCounts, lastFixedBy, type IssueStatus } from "@/lib/domain/issues";
import { UserError, type CurrentUser } from "./auth";
import { serialize } from "./serialize";
import { assertCanView, assertCanViewItem, developerIdsOf, getRunningLogs, getSettings } from "./work";
import { itemVisibilityFilter } from "./item-access";
import { projectSprints } from "./sprints";
import { rollupSchedule } from "@/lib/domain/sprints";
import { proposalContext } from "./proposals";
import type { ProposalRequest } from "@/lib/domain/proposals";
import { executionBlock } from "@/lib/domain/execution";
import { calendars, getProjection } from "./planning";
import { capacityOn } from "@/lib/domain/capacity";
import { originFor, type Origin } from "@/lib/domain/origin";
import { cache } from "react";
import { minutesBetween, workDateOf, startOfWorkDate } from "@/lib/domain/time";
import { timerSnapshot } from "@/lib/domain/timer";
import { dailyReport, taskTimeReport } from "@/lib/domain/reports";
import { canQaItem, canWorkOnItem, canViewItem, canTakeItem, canDevelop } from "@/lib/domain/permissions";
import type { Status } from "@/lib/domain/workflow";
import { healthFor } from "@/lib/domain/projection";

// ── shared plain types for the UI ──────────────────────
export type UserLite = { id: string; name: string; username: string; roles: string[] };
export type ItemRow = {
  dateChangeRequest?: { id: string; plannedStartDate: string; plannedFinishDate: string } | null;
  executionBlockedReason?: string | null;
  proposalRequest?: ProposalRequest | null;
  id: string;
  projectId: string;
  sprintId?: string | null;
  sprintName?: string | null;
  plannedStartDate?: string | null;
  plannedFinishDate?: string | null;
  isContext?: boolean;
  parentAccessible?: boolean;
  hasHiddenBlockers?: boolean;
  projectCode?: string;
  projectName?: string;
  parentId: string | null;
  parentTitle?: string | null;
  type: "task" | "subtask";
  title: string;
  description: string;
  priority: "low" | "medium" | "high" | "critical";
  assigneeId: string | null;
  qaUserId?: string | null;
  estimateHours: number;
  status: Status;
  qaRequired: boolean;
  qaCycles: number;
  submissionCount: number;
  branch?: string | null;
  isProposed: boolean;
  createdAt: string;
  loggedMin: number;
  hasSubtasks?: boolean;
  tags?: string[];
  blockedByItemIds?: string[];
  origin: Origin;
  requestedBy: string;
  requestedAt: string;
  issues: { total: number; unresolved: number; awaitingRetest: number };
};

export type IssueView = {
  id: string;
  number: number;
  title: string;
  description: string;
  severity: "low" | "medium" | "high" | "critical";
  status: IssueStatus;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  workItemId: string;
  itemTitle?: string;
  events: { kind: "status" | "comment"; status?: IssueStatus; by: string; byName: string; at: string; comment?: string | null }[];
};

/** Issues with names resolved, oldest first. */
export async function issueViews(filter: Record<string, unknown>): Promise<IssueView[]> {
  const issues = await Issue.find(filter).sort({ workItemId: 1, number: 1 }).lean();
  type Ev = { kind?: string | null; status?: string | null; by?: Types.ObjectId | null; at?: Date | null; comment?: string | null };
  const ids = issues.flatMap((i) => [i.createdBy, ...(i.events as Ev[]).map((e) => e.by)]).filter(Boolean);
  const [users, items] = await Promise.all([
    User.find({ _id: { $in: ids } }, { name: 1 }).lean(),
    WorkItem.find({ _id: { $in: issues.map((i) => i.workItemId) } }, { title: 1 }).lean(),
  ]);
  const name = (id: unknown) => users.find((u) => u._id.equals(id as Types.ObjectId))?.name ?? "";
  return issues.map((i) => ({
    ...serialize<IssueView>({ ...i, events: undefined }),
    createdByName: name(i.createdBy),
    itemTitle: items.find((x) => x._id.equals(i.workItemId))?.title ?? "",
    events: (i.events as Ev[]).map((e) => ({ kind: e.kind as "status" | "comment", status: (e.status ?? undefined) as IssueStatus | undefined, by: String(e.by), byName: name(e.by), at: (e.at as Date).toISOString(), comment: e.comment ?? null })),
  }));
}

/** The admin's name — the default requester for anything without one. */
export const adminName = cache(async () => (await User.findOne({ roles: "admin" }, { name: 1 }).sort({ createdAt: 1 }).lean())?.name ?? "Team lead");

/** Names used before as requesters, for the "Requested by" suggestions. */
export async function knownRequesters(): Promise<string[]> {
  await connectDb();
  const [a, b, c] = await Promise.all([WorkItem.distinct("requestedBy"), ChangeRequest.distinct("requestedBy"), Project.distinct("requestedBy")]);
  const seen = new Map<string, string>();
  for (const n of [await adminName(), ...a, ...b, ...c]) if (typeof n === "string" && n.trim()) seen.set(n.trim().toLowerCase(), seen.get(n.trim().toLowerCase()) ?? n.trim());
  return [...seen.values()].sort((x, y) => x.localeCompare(y));
}

export async function itemMinutes(itemIds: Types.ObjectId[]) {
  if (!itemIds.length) return new Map<string, { dev: number; rework: number; qa: number }>();
  const rows = await TimeLog.aggregate<{ _id: { item: Types.ObjectId; kind: string }; min: number }>([
    { $match: { workItemId: { $in: itemIds }, approvalStatus: "approved", endedAt: { $ne: null } } },
    { $group: { _id: { item: "$workItemId", kind: "$kind" }, min: { $sum: "$durationMin" } } },
  ]);
  const map = new Map<string, { dev: number; rework: number; qa: number }>();
  for (const r of rows) {
    const k = r._id.item.toString();
    const m = map.get(k) ?? { dev: 0, rework: 0, qa: 0 };
    m[r._id.kind as "dev" | "rework" | "qa"] += r.min;
    map.set(k, m);
  }
  return map;
}

export async function approvedLeafItems<T extends { _id: unknown }>(items: T[]): Promise<T[]> {
  if (!items.length) return [];
  const parentIds = new Set((await WorkItem.distinct("parentId", { parentId: { $in: items.map((i) => i._id) }, isProposed: false })).map(String));
  return items.filter((item) => !parentIds.has(String(item._id)));
}

async function toRows(items: Record<string, unknown>[], viewer?: CurrentUser): Promise<ItemRow[]> {
  const ids = items.map((i) => i._id as Types.ObjectId);
  // BUG-08: independent lookups in parallel.
  const [mins, parents, issueRows, admin, parentDocs, sprints, projects, settings] = await Promise.all([
    itemMinutes(ids),
    WorkItem.find({ parentId: { $in: ids }, isProposed: false }, { parentId: 1, assigneeId: 1, status: 1, estimateHours: 1, plannedStartDate: 1, plannedFinishDate: 1 }).lean(),
    ids.length ? Issue.find({ workItemId: { $in: ids } }, { workItemId: 1, status: 1 }).lean() : Promise.resolve([]),
    adminName(),
    WorkItem.find({ _id: { $in: items.map((i) => i.parentId).filter(Boolean) } }, { title: 1, assigneeId: 1, origin: 1, requestedBy: 1, requestedAt: 1, addedViaCrId: 1, createdAt: 1 }).lean(),
    Sprint.find({ _id: { $in: [...new Set(items.map((i) => i.sprintId).filter(Boolean))] } }, { name: 1, startDate: 1, projectId: 1 }).lean(),
    Project.find({ _id: { $in: [...new Set(items.map((i) => i.projectId))] } }, { status: 1, startDate: 1, archived: 1 }).lean(),
    getSettings(),
  ]);
  const parentSet = new Set(parents.map((p) => p.parentId!.toString()));
  const issuesOf = (id: string) => {
    const c = issueCounts(issueRows.filter((r) => r.workItemId.toString() === id).map((r) => r.status as IssueStatus));
    return { total: c.total, unresolved: c.unresolved, awaitingRetest: c.awaitingRetest };
  };
  const parentOf = new Map(parentDocs.map((p) => [p._id.toString(), p]));
  return items.map((i) => {
    const project = projects.find((p) => String(p._id) === String(i.projectId));
    const sprint = sprints.find((s) => String(s._id) === String(i.sprintId) && String(s.projectId) === String(i.projectId));
    const projectDate = project?.startDate ? new Date(project.startDate) : null;
    const executionBlockedReason = executionBlock(project ? { status: project.status, archived: project.archived, startDate: projectDate && Number.isFinite(projectDate.getTime()) ? projectDate.toISOString().slice(0, 10) : "" } : null, sprint ?? null, workDateOf(new Date(), settings.timezone), !!i.isProposed);
    const visibleItem = serialize<ItemRow>(i) as ItemRow & { proposalDecision?: unknown; originalPlan?: unknown };
    if (viewer && !canViewAll(viewer) && !viewer.isQa) { delete visibleItem.proposalDecision; delete visibleItem.originalPlan; }
    const m = mins.get(String(i._id));
    const parent = i.parentId ? parentOf.get(String(i.parentId)) : null;
    const parentAccessible = !parent || !viewer || canViewItem(viewer, { assigneeId: parent.assigneeId?.toString() });
    const req = parentAccessible ? originFor(i as Parameters<typeof originFor>[0], parent as Parameters<typeof originFor>[1], admin) : { origin: "original" as const, requestedBy: "", requestedAt: new Date(i.createdAt as Date).toISOString() };
    const children = parents.filter((p) => String(p.parentId) === String(i._id) && (!viewer || canViewItem(viewer, { assigneeId: p.assigneeId?.toString() })));
    const parentSchedule = parentSet.has(String(i._id)) ? rollupSchedule(children) : null;
    return { ...visibleItem, ...req, executionBlockedReason, parentTitle: parent?.title ?? null, parentAccessible, ...(parentSchedule ? { status: children.length ? deriveParentStatus(children.map((c) => c.status as Status)) : "todo" as Status, plannedStartDate: parentSchedule.plannedStartDate, plannedFinishDate: parentSchedule.plannedFinishDate, estimateHours: children.reduce((sum, c) => sum + (c.estimateHours ?? 0), 0) } : {}), blockedByItemIds: viewer && !canViewAll(viewer) && !viewer.isQa ? [] : serialize<string[]>(i.blockedByItemIds ?? []), hasHiddenBlockers: !!(viewer && !canViewAll(viewer) && !viewer.isQa && (i.blockedByItemIds as unknown[] | undefined)?.length), sprintName: sprints.find((s) => String(s._id) === String(i.sprintId))?.name ?? null, issues: issuesOf(String(i._id)), loggedMin: m ? m.dev + m.rework : 0, hasSubtasks: parentSet.has(String(i._id)) };
  });
}

async function projectIdsFor(user: CurrentUser) {
  const filter = canViewAll(user) ? { archived: false } : { memberIds: new Types.ObjectId(user.id), archived: false };
  return (await Project.find(filter, { _id: 1 }).lean()).map((p) => p._id);
}

async function withProjectInfo(rows: ItemRow[]) {
  if (!rows.length) return rows;
  const [projects, parents] = await Promise.all([
    Project.find({ _id: { $in: [...new Set(rows.map((r) => r.projectId))] } }, { code: 1, name: 1 }).lean(),
    WorkItem.find({ _id: { $in: rows.map((r) => r.parentId).filter(Boolean) } }, { title: 1 }).lean(),
  ]);
  const pm = new Map(projects.map((p) => [p._id.toString(), p]));
  const parm = new Map(parents.map((p) => [p._id.toString(), p.title]));
  return rows.map((r) => ({ ...r, projectCode: pm.get(r.projectId)?.code, projectName: pm.get(r.projectId)?.name, parentTitle: r.parentId ? parm.get(r.parentId) ?? null : null }));
}

// ── running timers (for the global bar) ────────────────
export type RunningTimer = { itemId: string; title: string; projectId: string; projectCode: string; kind: "dev" | "rework" | "qa"; startedAt: string; accumulatedMs: number; confirmationDeadline?: string } | null;
export type RunningTimers = NonNullable<RunningTimer>[];

export async function runningTimers(user: CurrentUser): Promise<RunningTimers> {
  // Reading a PM page must never auto-pause historical timers through getRunningLogs.
  if (isReadOnly(user)) return [];
  await connectDb();
  const logs = await getRunningLogs(user.id);
  return Promise.all(logs.map(async (log) => {
    const [item, project, closed] = await Promise.all([
      WorkItem.findById(log.workItemId, { title: 1 }).lean(),
      Project.findById(log.projectId, { code: 1 }).lean(),
      TimeLog.find({ workItemId: log.workItemId, userId: user.id, kind: log.kind, approvalStatus: "approved", endedAt: { $ne: null, $lte: log.startedAt } }, { startedAt: 1, endedAt: 1 }).lean(),
    ]);
    // Keep second-level precision across pauses; durationMin is rounded for reports.
    const accumulatedMs = closed.reduce((total, segment) => total + Math.max(0, segment.endedAt!.getTime() - segment.startedAt.getTime()), 0);
    return {
      itemId: log.workItemId.toString(),
      title: item?.title ?? "",
      projectId: log.projectId.toString(),
      projectCode: project?.code ?? "",
      kind: log.kind as "dev" | "rework" | "qa",
      startedAt: log.startedAt.toISOString(),
      accumulatedMs,
      ...(log.confirmationRequestedAt ? { confirmationDeadline: new Date(log.confirmationRequestedAt.getTime() + 3_600_000).toISOString() } : {}),
    };
  }));
}

export async function unreadCount(user: CurrentUser) {
  await connectDb();
  return Notification.countDocuments({ userId: user.id, isRead: false });
}

// ── people ─────────────────────────────────────────────
export async function allUsersLite(): Promise<UserLite[]> {
  const us = await User.find({}, { name: 1, username: 1, roles: 1 }).sort({ name: 1 }).lean();
  return serialize(us);
}

async function minutesFor(userId: string, fromDate: string, toDate: string) {
  const logs = await TimeLog.find({ userId, workDate: { $gte: fromDate, $lte: toDate }, approvalStatus: "approved", endedAt: { $ne: null } }, { durationMin: 1 }).lean();
  return logs.reduce((s, l) => s + l.durationMin, 0);
}

function weekStart(today: string) {
  const d = new Date(`${today}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

// ── My Work ────────────────────────────────────────────
export async function myWork(user: CurrentUser) {
  await connectDb();
  // Perf: independent lookups run together.
  const [{ timezone }, projectIds, waitingOn, requestedFromMe] = await Promise.all([
    getSettings(),
    projectIdsFor(user),
    depRows({ requesterId: user.id, status: { $ne: "resolved" } }),
    depRows({ providerId: user.id, status: { $ne: "resolved" } }),
  ]);
  const today = workDateOf(new Date(), timezone);
  const items = await WorkItem.find({ assigneeId: user.id, projectId: { $in: projectIds }, status: { $nin: FINISHED } }).sort({ createdAt: 1 }).lean();
  const rank = { critical: 0, high: 1, medium: 2, low: 3 } as const;
  const [rowsAll, todayMin, weekMin] = await Promise.all([
    (async () => withProjectInfo(await toRows(items, user)))(),
    minutesFor(user.id, today, today),
    minutesFor(user.id, weekStart(today), today),
  ]);
  const rows = rowsAll.filter((r) => !r.hasSubtasks).sort((a, b) => rank[a.priority] - rank[b.priority]);
  return {
    items: rows,
    waitingOn,
    requestedFromMe,
    todayMin,
    weekMin,
    capacityMin: user.capacityHoursPerDay * 60,
    today,
  };
}

export type DepRow = {
  id: string;
  workItemId: string;
  itemTitle: string;
  projectId: string;
  requesterId: string;
  requesterName: string;
  providerId: string | null;
  providerName: string;
  description: string;
  neededBy: string | null;
  status: "open" | "acknowledged" | "delivered" | "resolved";
  keepWorking: boolean;
  providerItemId: string | null;
  createdAt: string;
  events: { status: string; by: string; at: string; note?: string | null }[];
};

export async function depRows(filter: Record<string, unknown>): Promise<DepRow[]> {
  const deps = await Dependency.find(filter).sort({ createdAt: -1 }).limit(200).lean();
  const userIds = deps.flatMap((d) => [d.requesterId, d.providerId]);
  const [users, items] = await Promise.all([
    User.find({ _id: { $in: userIds } }, { name: 1 }).lean(),
    WorkItem.find({ _id: { $in: deps.map((d) => d.workItemId) } }, { title: 1 }).lean(),
  ]);
  const un = new Map(users.map((u) => [u._id.toString(), u.name]));
  const it = new Map(items.map((i) => [i._id.toString(), i.title]));
  return deps.map((d) => ({
    ...serialize<DepRow>(d),
    itemTitle: it.get(d.workItemId.toString()) ?? "",
    requesterName: un.get(d.requesterId.toString()) ?? "",
    providerName: d.providerId ? un.get(d.providerId.toString()) ?? "" : d.externalProviderName ?? "",
  }));
}

// ── QA home ────────────────────────────────────────────
export async function qaHome(user: CurrentUser) {
  await connectDb();
  const teamView = canViewAll(user);
  // Perf: independent lookups run together.
  const [projectIds, failedSubs] = await Promise.all([
    projectIdsFor(user),
    Submission.find({ ...(!teamView ? { "qa.userId": new Types.ObjectId(user.id) } : {}), "qa.result": "fail" }).sort({ "qa.at": -1 }).limit(10).lean(),
  ]);
  const [ready, inQa, failedItems, fixedIssues] = await Promise.all([
    WorkItem.find({ projectId: { $in: projectIds }, status: "ready_for_qa" }).sort({ updatedAt: 1 }).lean(),
    WorkItem.find({ projectId: { $in: projectIds }, status: "in_qa", ...(teamView ? {} : { qaUserId: user.id }) }).lean(),
    WorkItem.find({ _id: { $in: failedSubs.map((s) => s.workItemId) }, projectId: { $in: projectIds } }).lean(),
    Issue.find({ projectId: { $in: projectIds }, status: "fixed" }, { workItemId: 1, number: 1, title: 1, events: 1 }).sort({ updatedAt: 1 }).lean(),
  ]);
  const retestItems = fixedIssues.length ? await WorkItem.find({ _id: { $in: fixedIssues.map(issue => issue.workItemId) }, projectId: { $in: projectIds }, isProposed: false }, { title: 1, assigneeId: 1 }).lean() : [];
  const retestTasks = new Map(retestItems.map(item => [String(item._id), item]));
  const rowsOf = async (docs: Record<string, unknown>[]) => withProjectInfo(await toRows(docs));
  const testerIds = teamView ? inQa.map((item) => item.qaUserId).filter(Boolean) : [];
  const [devs, readyRows, inQaRows, failedRows, testers] = await Promise.all([
    developerIdsOf([...ready, ...inQa, ...retestItems].map((item) => item._id)),
    rowsOf(ready), rowsOf(inQa), rowsOf(failedItems),
    testerIds.length ? User.find({ _id: { $in: testerIds } }, { name: 1 }).lean() : [],
  ]);
  const testerNames = new Map(testers.map((tester) => [String(tester._id), tester.name]));
  const withEligibility = (row: ItemRow) => ({
    ...row, canTest: canQaItem(user, { assigneeId: row.assigneeId, developerIds: devs.get(row.id) ?? [] }),
  });
  return {
    retests: fixedIssues.flatMap(issue => {
      const itemId = String(issue.workItemId);
      const task = retestTasks.get(itemId);
      if (!task) return [];
      const eligible = canQaItem(user, { assigneeId: task.assigneeId?.toString(), developerIds: devs.get(itemId) });
      if (!teamView && (!eligible || lastFixedBy(issue.events) === user.id)) return [];
      return [{ id: String(issue._id), number: issue.number, title: issue.title, itemId, itemTitle: task.title }];
    }),
    queue: readyRows.map(withEligibility).filter((row) => teamView || row.canTest),
    inQa: inQaRows.map((row) => ({ ...withEligibility(row), testerName: testerNames.get(row.qaUserId ?? "") })),
    recentlyFailed: failedRows.map((r) => ({
      ...r,
      reason: failedSubs.find((s) => s.workItemId.toString() === r.id)?.qa?.reason ?? "",
    })),
  };
}

// ── Projects ───────────────────────────────────────────
export type ProjectCard = {
  id: string;
  name: string;
  code: string;
  description: string;
  status: string;
  priority: string;
  startDate: string;
  deadline: string;
  memberIds: string[];
  estimateHours: number;
  loggedMin: number;
  doneHours: number;
  itemCount: number;
  doneCount: number;
  openDeps: number;
  health: "on_track" | "at_risk" | "will_miss" | null;
  projectedFinish: string | null;
};

/** Perf: cached per request (the project page and dashboard both ask), and independent queries run together. */
export const projectCards = cache(async (user: CurrentUser): Promise<ProjectCard[]> => {
  await connectDb();
  const filter = canViewAll(user) ? { archived: false } : { memberIds: new Types.ObjectId(user.id), archived: false };
  const [projects, proj] = await Promise.all([Project.find(filter).sort({ deadline: 1 }).lean(), getProjection()]);
  const ids = projects.map((p) => p._id);
  const items = await WorkItem.find({ projectId: { $in: ids }, isProposed: false, ...itemVisibilityFilter(user) }, { projectId: 1, parentId: 1, estimateHours: 1, status: 1 }).lean();
  const [leaves, deps] = await Promise.all([
    approvedLeafItems(items),
    Dependency.aggregate<{ _id: Types.ObjectId; n: number }>([
      { $match: { projectId: { $in: ids }, status: { $ne: "resolved" }, ...(!canViewAll(user) && !user.isQa ? { workItemId: { $in: items.map((i) => i._id) } } : {}) } },
      { $group: { _id: "$projectId", n: { $sum: 1 } } },
    ]),
  ]);
  const mins = await itemMinutes(leaves.map((l) => l._id));
  const health = proj.projects;
  return projects.map((p) => {
    const mine = leaves.filter((l) => l.projectId.equals(p._id));
    const m = (i: (typeof mine)[number]) => mins.get(i._id.toString());
    const finish = mine.map((i) => proj.items[String(i._id)]?.finish).filter((d): d is string => !!d).sort().at(-1) ?? null;
    const scoped = !canViewAll(user) && !user.isQa;
    return {
      ...serialize<ProjectCard>({ ...p, dateHistory: undefined }),
      estimateHours: mine.reduce((s, i) => s + (i.estimateHours ?? 0), 0),
      doneHours: mine.filter((i) => isFinished(i.status)).reduce((s, i) => s + (i.estimateHours ?? 0), 0),
      loggedMin: mine.reduce((s, i) => s + (m(i)?.dev ?? 0) + (m(i)?.rework ?? 0), 0),
      itemCount: mine.length,
      doneCount: mine.filter((i) => isFinished(i.status)).length,
      openDeps: deps.find((d) => d._id.equals(p._id))?.n ?? 0,
      health: scoped ? healthFor(finish, p.deadline.toISOString().slice(0, 10), proj.input.settings.deadlineBufferDays) : health[p._id.toString()]?.health ?? null,
      projectedFinish: scoped ? finish : health[p._id.toString()]?.finish ?? null,
    };
  });
});

export async function projectDetail(user: CurrentUser, id: string) {
  await connectDb();
  if (!Types.ObjectId.isValid(id)) throw new UserError("Not found.");
  const p = await assertCanView(user, id);
  const [items, members, cards, admin] = await Promise.all([
    WorkItem.find({ projectId: p._id, ...itemVisibilityFilter(user) }).sort({ queueOrder: 1, createdAt: 1 }).lean(),
    User.find({ _id: { $in: p.memberIds ?? [] } }, { name: 1, username: 1, roles: 1 }).sort({ name: 1 }).lean(),
    projectCards(user),
    adminName(),
  ]);
  const rows = await toRows(items, user);
  const [sprints, settings, holidays] = await Promise.all([projectSprints(p._id), getSettings(), Leave.find({ userId: null }, { from: 1, to: 1 }).lean()]);
  const card = cards.find((c) => c.id === id);
  return {
    project: {
      ...serialize<ProjectCard & { dateHistory: { field: string; from: string; to: string; reason: string; by: string; at: string }[] }>(p),
      requestedBy: (p.requestedBy as string | null)?.trim() || admin,
      requestedAt: new Date((p.requestedAt as Date | null) ?? (p.createdAt as Date)).toISOString(),
      health: card?.health ?? null,
      projectedFinish: card?.projectedFinish ?? null,
    },
    stats: card,
    items: rows,
    sprints,
    calendar: { workDays: settings.defaultWorkDays, holidays: holidays.map((h) => ({ from: h.from, to: h.to })) },
    members: serialize<UserLite[]>(members),
    requesters: canViewAll(user) ? await knownRequesters() : [],
    adminName: admin,
  };
}

// ── Item detail (drawer) ───────────────────────────────
export async function itemDetail(user: CurrentUser, id: string) {
  await connectDb();
  if (!Types.ObjectId.isValid(id)) throw new UserError("Not found.");
  const item = await WorkItem.findById(id).lean();
  if (!item) throw new UserError("That item no longer exists.");
  const project = await assertCanViewItem(user, item);
  const { timezone } = await getSettings();
  const [subtasks, submissions, deps, comments, acts, logs, parent] = await Promise.all([
    WorkItem.find({ parentId: item._id, ...itemVisibilityFilter(user) }).sort({ createdAt: 1 }).lean(),
    Submission.find({ workItemId: item._id }).sort({ number: -1 }).lean(),
    depRows({ workItemId: item._id, ...(!canViewAll(user) && !user.isQa ? { $or: [{ requesterId: user.id }, { providerId: user.id }] } : {}) }),
    Comment.find({ workItemId: item._id }).sort({ createdAt: 1 }).lean(),
    Activity.find({ workItemId: item._id }).sort({ createdAt: -1 }).limit(100).lean(),
    TimeLog.find({ workItemId: item._id, approvalStatus: "approved" }).sort({ startedAt: -1 }).lean(),
    item.parentId ? WorkItem.findById(item.parentId, { title: 1 }).lean() : null,
  ]);
  // BUG-56: requests still waiting for the admin show on the task's Time tab too.
  const [pendingManual, pendingCorrections] = await Promise.all([
    TimeLog.find({ workItemId: item._id, approvalStatus: "pending" }, { userId: 1, startedAt: 1, endedAt: 1, durationMin: 1, reason: 1 }).sort({ startedAt: -1 }).lean(),
    TimeCorrection.find({ workItemId: item._id, status: "pending" }, { requesterId: 1, requestedStart: 1, requestedEnd: 1, reason: 1 }).sort({ createdAt: -1 }).lean(),
  ]);
  const pendingTime = [
    ...pendingManual.map((l) => ({ id: l._id.toString(), kind: "manual" as const, userId: String(l.userId), startedAt: l.startedAt.toISOString(), endedAt: l.endedAt?.toISOString() ?? null, reason: (l as { reason?: string | null }).reason ?? "" })),
    ...pendingCorrections.map((c) => ({ id: c._id.toString(), kind: "correction" as const, userId: String(c.requesterId), startedAt: c.requestedStart.toISOString(), endedAt: c.requestedEnd?.toISOString() ?? null, reason: c.reason ?? "" })),
  ];
  const members = await User.find({ _id: { $in: project.memberIds ?? [] } }, { name: 1, username: 1, roles: 1 }).sort({ name: 1 }).lean();
  const closed = logs.filter((l) => l.endedAt);
  const assigneeId = item.assigneeId?.toString() ?? null;
  const qaSubj = { assigneeId, developerIds: [...new Set(submissions.map((s) => s.developerId?.toString()).filter((d): d is string => !!d))] };
  // BUG-08: these lookups don't depend on each other, so run them in one round.
  const [[row], subtaskRows, proj, siblings, blockers, users, requesters, admin, issues] = await Promise.all([
    toRows([item], user),
    toRows(subtasks, user),
    getProjection(),
    canViewAll(user) ? WorkItem.find({ projectId: item.projectId, _id: { $ne: item._id }, isProposed: false }, { title: 1, status: 1, parentId: 1 }).sort({ createdAt: 1 }).lean() : Promise.resolve([]),
    WorkItem.find({ _id: { $in: item.blockedByItemIds ?? [] }, ...itemVisibilityFilter(user) }, { title: 1, status: 1 }).lean(),
    canViewAll(user) ? allUsersLite() : Promise.resolve(serialize<UserLite[]>(members)),
    canViewAll(user) ? knownRequesters() : Promise.resolve([] as string[]),
    adminName(),
    issueViews({ workItemId: item._id }),
  ]);
  const visibleActivity = acts.map((entry) => {
    if (canViewAll(user) || user.isQa || String(entry.actorId) === user.id) return entry;
    let text = entry.text;
    // Activity belongs to this authorized item. Only cross-item references need masking.
    const proposed = /^proposed a subtask "([\s\S]*)"$/.exec(text);
    if (proposed && !subtasks.some((child) => child.title === proposed[1])) text = "A subtask was proposed.";
    if (text.startsWith("set “blocked by”")) {
      const titles = [...text.matchAll(/“([^”]+)”/g)].slice(1).map((match) => match[1]);
      const reconstructed = `set “blocked by” ${titles.map((title) => `“${title}”`).join(", ")}`;
      if (!titles.length || reconstructed !== text || titles.some((title) => !blockers.some((blocker) => blocker.title === title))) text = "Task dependencies updated.";
    }
    if (/\bdependency\b/.test(text) && !deps.some((dep) => text.includes(`"${dep.description}"`))) text = "A dependency was updated.";
    // Project-wide change requests can include scope the developer cannot access.
    text = text.replace(/^(re-estimated [\d.]+ h → [\d.]+ h) via “[\s\S]*”$/, "$1 via a change request");
    text = text.replace(/^added via change request “[\s\S]*” \(est ([\d.]+) h\)$/, "added via a change request (est $1 h)");
    return { ...entry, text };
  });
  return {
    item: { ...row, hasHiddenBlockers: (item.blockedByItemIds?.length ?? 0) > blockers.length, parentTitle: parent?.title ?? null, projectCode: project.code, projectName: project.name },
    subtasks: subtaskRows,
    sprints: await projectSprints(item.projectId),
    proposalContext: canViewAll(user) && item.isProposed ? await proposalContext(item.parentId, item.assigneeId) : null,
    submissions: serialize<SubmissionView[]>(submissions),
    dependencies: deps,
    comments: serialize<{ id: string; authorId: string; body: string; createdAt: string; editedAt?: string | null }[]>(comments),
    activity: serialize<{ id: string; actorId: string; text: string; createdAt: string }[]>(visibleActivity),
    segments: serialize<{ id: string; userId: string; kind: string; startedAt: string; endedAt: string | null; durationMin: number; pauseReason: string | null; source: string; needsReview: boolean }[]>(logs),
    report: taskTimeReport(closed.map((l) => ({ workItemId: String(l.workItemId), startedAt: l.startedAt, endedAt: l.endedAt!, durationMin: l.durationMin, kind: l.kind, submissionNumber: l.submissionNumber })), row.estimateHours, timezone),
    pendingTime,
    members: serialize<UserLite[]>(members),
    users,
    plan: proj.items[id] ?? null,
    projectStatus: project.status as string,
    requesters,
    adminName: admin,
    blockedBy: blockers.map((b) => ({ id: b._id.toString(), title: b.title, status: b.status as Status })),
    // BUG-43: an item can't wait for its own parent or subtasks, so they aren't offered.
    projectItems: siblings.filter((x) => !x.parentId?.equals(item._id) && !(item.parentId && x._id.equals(item.parentId))).map((x) => ({ id: x._id.toString(), title: x.title, isSubtask: !!x.parentId })),
    issues,
    can: {
      readOnly: isReadOnly(user),
      reschedule: !item.dateChangeRequest && !item.isProposed && !row.hasSubtasks && !isFinished(item.status) && (canWorkOnItem(user, { assigneeId }) || (canDevelop(user) && !assigneeId)),
      fixIssues: !row.executionBlockedReason && canWorkOnItem(user, { assigneeId }),
      qaIssues: !row.executionBlockedReason && canQaItem(user, qaSubj),
      logIssue: !row.executionBlockedReason && canQaItem(user, qaSubj),
      work: canWorkOnItem(user, { assigneeId }) || canTakeItem(user, { assigneeId, status: item.status, isProposed: item.isProposed }),
      raise: canWorkOnItem(user, { assigneeId }) && assigneeId === user.id,
      qa: canQaItem(user, qaSubj) && ["ready_for_qa", "ready_for_prod", "done"].includes(item.status) && item.submissionCount > 0,
      recordQa: canQaItem(user, qaSubj) && item.status === "in_qa" && (canViewAll(user) || item.qaUserId?.toString() === user.id),
      admin: user.isAdmin,
      propose: !canViewAll(user) && !item.isProposed && item.type === "task" && canWorkOnItem(user, { assigneeId }),
    },
  };
}

export type SubmissionView = {
  id: string;
  number: number;
  developerId: string;
  commits: { url: string; provider: string; repo: string; commitId: string; description: string }[];
  fixDescription: string | null;
  note: string | null;
  devHoursSinceLast: number;
  submittedAt: string;
  qaRequired: boolean;
  qa: { userId: string | null; result: "pending" | "pass" | "fail" | "not_required"; reason: string | null; qaHours: number; at: string | null };
};

/** BUG-31 / BUG-61: names for browser tab titles, only when the viewer may see them. */
export async function pageTitleFor(user: CurrentUser, kind: "project" | "user", id: string): Promise<string | null> {
  if (!Types.ObjectId.isValid(id)) return null;
  await connectDb();
  if (kind === "user") return canViewAll(user) ? ((await User.findById(id, { name: 1 }).lean())?.name ?? null) : null;
  const p = await Project.findById(id, { name: 1, memberIds: 1 }).lean();
  if (!p || !(canViewAll(user) || (p.memberIds ?? []).some((m: Types.ObjectId) => m.equals(user.id)))) return null;
  return p.name;
}

// ── Admin dashboard ────────────────────────────────────
export async function adminDashboard(user: CurrentUser) {
  await connectDb();
  const { timezone, autoPauseHours } = await getSettings();
  const now = new Date();
  const today = workDateOf(now, timezone);
  const dayStart = startOfWorkDate(today, timezone);
  // Perf: everything below is independent of each other — one round of queries, not ten.
  const [users, openTimers, todayLogs, staleDeps, reviewLogs, proposedItems, retestIds, blockedOrRetest, openDeps, cards] = await Promise.all([
    User.find({ isActive: true }, { name: 1, username: 1, roles: 1, capacityHoursPerDay: 1 }).sort({ name: 1 }).lean(),
    TimeLog.find({ endedAt: null, source: "timer" }).lean(),
    TimeLog.find({ workDate: today, approvalStatus: "approved" }).lean(),
    depRows({ status: { $ne: "resolved" }, createdAt: { $lt: new Date(Date.now() - 2 * 86_400_000) } }),
    TimeLog.find({ needsReview: true }).sort({ startedAt: -1 }).limit(20).lean(),
    WorkItem.find({ isProposed: true }).lean(),
    Issue.distinct("workItemId", { status: "fixed" }),
    WorkItem.find({ isProposed: false, status: "blocked" }).lean(),
    depRows({ status: { $ne: "resolved" } }),
    projectCards(user),
  ]);
  const timerStates = openTimers.map((timer) => {
    const { endedAt, autoPaused } = timerSnapshot(timer, now, autoPauseHours, timezone);
    const startedToday = timer.startedAt < dayStart ? dayStart : timer.startedAt;
    return { timer, active: !autoPaused, accruedMin: Math.max(0, minutesBetween(startedToday, endedAt)) };
  });
  const activeItemIds = timerStates.filter((row) => row.active).map(({ timer }) => timer.workItemId);
  const runItems = await WorkItem.find({ _id: { $in: activeItemIds } }, { title: 1, projectId: 1 }).lean();
  const runItemsById = new Map(runItems.map((item) => [String(item._id), item]));

  const people = users.flatMap((u) => {
    const logs = todayLogs.filter((l) => l.userId.equals(u._id));
    const timers = timerStates.filter(({ timer }) => timer.userId.equals(u._id));
    const active = timers.filter((row) => row.active);
    const doneMin = logs.reduce((total, log) => total + (log.endedAt ? log.durationMin : 0), 0);
    const todayMin = doneMin + timers.reduce((total, timer) => total + timer.accruedMin, 0);
    if (((u.roles ?? []).includes("admin") || isReadOnly({ roles: u.roles ?? [] })) && !logs.length && !active.length && todayMin === 0) return [];
    const current = active.flatMap(({ timer }) => {
      const item = runItemsById.get(String(timer.workItemId));
      return item ? [{ itemId: String(item._id), projectId: String(item.projectId), title: item.title, kind: timer.kind, startedAt: timer.startedAt.toISOString() }] : [];
    });
    return [{
      id: u._id.toString(),
      name: u.name,
      capacityMin: (u.capacityHoursPerDay ?? 8) * 60,
      todayMin,
      state: active.length ? ("working" as const) : todayMin > 0 && now < fromZonedTime(`${today}T21:00:00`, timezone) ? ("break" as const) : ("offline" as const),
      current,
    }];
  });

  // Needs attention. Perf: only build full rows for items that actually need attention.
  const [leaves, retestItems, reviewItems] = await Promise.all([
    WorkItem.find({ status: { $nin: FINISHED }, isProposed: false, estimateHours: { $gt: 0 } }, { _id: 1, estimateHours: 1 }).lean(),
    WorkItem.find({ _id: { $in: retestIds }, isProposed: false, status: { $nin: FINISHED } }).lean(),
    WorkItem.find({ _id: { $in: reviewLogs.map((l) => l.workItemId) } }, { title: 1, projectId: 1 }).lean(),
  ]);
  const [mins, parentRows] = await Promise.all([
    itemMinutes(leaves.map((l) => l._id)),
    WorkItem.find({ parentId: { $in: leaves.map((l) => l._id) }, isProposed: false }, { parentId: 1 }).lean(),
  ]);
  const parents = new Set(parentRows.map((p) => p.parentId!.toString()));
  const overIds = leaves.filter((l) => !parents.has(l._id.toString()) && ((mins.get(l._id.toString())?.dev ?? 0) + (mins.get(l._id.toString())?.rework ?? 0)) > (l.estimateHours ?? 0) * 60).map((l) => l._id);
  const overDocs = overIds.length ? await WorkItem.find({ _id: { $in: overIds } }).lean() : [];
  const rowsOf = async (docs: Record<string, unknown>[]) => withProjectInfo(await toRows(docs));
  const [overRows, stuck, proposed] = await Promise.all([
    rowsOf(overDocs),
    // BUG-48: blocked work and fixes waiting for a retest also need someone to act.
    rowsOf([...blockedOrRetest, ...retestItems.filter((r) => !blockedOrRetest.some((b) => b._id.equals(r._id)))]),
    rowsOf(proposedItems),
  ]);
  const overEstimate = overRows.map((r) => ({ ...r, loggedMin: (mins.get(r.id)?.dev ?? 0) + (mins.get(r.id)?.rework ?? 0) }));
  const blocked = stuck.filter((r) => r.status === "blocked");
  const retest = stuck.filter((r) => r.status !== "blocked" && r.issues.awaitingRetest > 0);
  const userName = new Map(users.map((u) => [u._id.toString(), u.name]));

  return {
    projects: cards,
    people,
    overEstimate,
    staleDeps,
    blocked,
    retest,
    openDeps,
    needsReview: reviewLogs.map((l) => ({
      id: l._id.toString(),
      userName: userName.get(l.userId.toString()) ?? "",
      itemTitle: reviewItems.find((i) => i._id.equals(l.workItemId))?.title ?? "",
      href: `/items/${l.workItemId}`,
      durationMin: l.durationMin,
      workDate: l.workDate,
    })),
    proposed: proposed.map((p) => ({ ...p, proposerName: userName.get(p.assigneeId ?? "") ?? "" })),
    today,
  };
}

// ── Users (admin) ──────────────────────────────────────
export async function usersAdmin() {
  await connectDb();
  const users = await User.find({}, { passwordHash: 0, passwordEnc: 0 }).sort({ isActive: -1, name: 1 }).lean();
  const items = await WorkItem.find({ status: { $nin: FINISHED }, isProposed: false }, { assigneeId: 1, estimateHours: 1, parentId: 1 }).lean();
  const parentIds = new Set(items.filter((i) => i.parentId).map((i) => i.parentId!.toString()));
  const leaves = items.filter((i) => !parentIds.has(i._id.toString()));
  const mins = await itemMinutes(leaves.map((l) => l._id));
  const projects = await Project.find({ archived: false }, { code: 1, memberIds: 1 }).lean();
  return users.map((u) => {
    const mine = leaves.filter((l) => l.assigneeId?.equals(u._id));
    const remainingH = mine.reduce((s, l) => {
      const m = mins.get(l._id.toString());
      return s + Math.max((l.estimateHours ?? 0) - ((m?.dev ?? 0) + (m?.rework ?? 0)) / 60, 0);
    }, 0);
    return {
      ...serialize<{ id: string; name: string; username: string; email?: string; phone?: string; roles: string[]; isActive: boolean; capacityHoursPerDay: number; lockedUntil: string | null; createdAt: string }>(u),
      locked: !!u.lockedUntil && u.lockedUntil.getTime() > Date.now(),
      remainingHours: Math.round(remainingH * 4) / 4,
      projects: projects.filter((p) => (p.memberIds ?? []).some((m: Types.ObjectId) => m.equals(u._id))).map((p) => p.code),
    };
  });
}

// ── Reports ────────────────────────────────────────────
export async function dailyWorkReport(user: CurrentUser, targetUserId: string, date: string) {
  await connectDb();
  if (!canViewAll(user) && targetUserId !== user.id) throw new UserError("You can only see your own reports.");
  const target = await User.findById(targetUserId, { name: 1, capacityHoursPerDay: 1 }).lean();
  if (!target) throw new UserError("User not found.");
  const { timezone, autoPauseHours } = await getSettings();
  const logs = await TimeLog.find({ userId: target._id, workDate: date, approvalStatus: "approved" }).sort({ startedAt: 1 }).lean();
  const now = new Date();
  const closed = logs.map((l) => {
    const snapshot = !l.endedAt && l.source === "timer" ? timerSnapshot(l, now, autoPauseHours, timezone) : null;
    const endedAt = l.endedAt ?? snapshot?.endedAt ?? now;
    return {
      workItemId: l.workItemId.toString(),
      startedAt: l.startedAt,
      endedAt,
      durationMin: l.endedAt ? l.durationMin : Math.max(0, minutesBetween(l.startedAt, endedAt)),
      pauseReason: l.pauseReason,
      kind: l.kind,
      source: l.source as string,
      running: !l.endedAt && !snapshot?.autoPaused,
    };
  });
  // BUG-70: same calendar capacity as the Timesheet (work days, leave, holidays).
  const cal = await calendars();
  const person = cal.people.find((p) => p.id === targetUserId);
  const r = dailyReport(closed, person ? capacityOn(date, person, cal.holidays) : (target.capacityHoursPerDay ?? 8));
  const items = await WorkItem.find({ _id: { $in: r.perTask.map((t) => t.workItemId) } }, { title: 1, projectId: 1 }).lean();
  const projects = await Project.find({ _id: { $in: items.map((i) => i.projectId) } }, { code: 1 }).lean();
  const label = (id: string) => {
    const i = items.find((x) => x._id.toString() === id);
    const p = projects.find((x) => i && x._id.equals(i.projectId));
    return { title: i?.title ?? "", projectCode: p?.code ?? "", projectId: i?.projectId.toString() ?? "" };
  };
  return {
    user: { id: target._id.toString(), name: target.name },
    date,
    dayStart: startOfWorkDate(date, timezone).toISOString(),
    report: {
      ...r,
      firstStart: r.firstStart?.toISOString() ?? null,
      lastStop: r.lastStop?.toISOString() ?? null,
      breaks: r.breaks.map((b) => ({ ...b, from: b.from.toISOString(), to: b.to.toISOString() })),
      perTask: r.perTask.map((t) => ({ ...t, ...label(t.workItemId) })),
    },
    segments: closed.map((c) => ({ ...c, startedAt: c.startedAt.toISOString(), endedAt: c.endedAt.toISOString(), ...label(c.workItemId) })),
  };
}

export async function notificationsFor(user: CurrentUser) {
  await connectDb();
  const ns = await Notification.find({ userId: user.id }).sort({ createdAt: -1 }).limit(100).lean();
  return serialize<{ id: string; type: string; text: string; href: string | null; isRead: boolean; createdAt: string }[]>(ns);
}
