import "server-only";
import { FINISHED, isFinished } from "@/lib/domain/workflow";
import { Types } from "mongoose";
import { connectDb } from "./db";
import { Activity, ChangeRequest, Comment, Dependency, Issue, Notification, Project, Submission, TimeCorrection, TimeLog, User, WorkItem } from "./models";
import { issueCounts, type IssueStatus } from "@/lib/domain/issues";
import { UserError, type CurrentUser } from "./auth";
import { serialize } from "./serialize";
import { assertCanView, developerIdsOf, getRunningLog, getSettings } from "./work";
import { calendars, getProjection } from "./planning";
import { capacityOn } from "@/lib/domain/capacity";
import { originFor, type Origin } from "@/lib/domain/origin";
import { cache } from "react";
import { workDateOf, startOfWorkDate } from "@/lib/domain/time";
import { dailyReport, taskTimeReport } from "@/lib/domain/reports";
import { canQaItem, canWorkOnItem } from "@/lib/domain/permissions";
import type { Status } from "@/lib/domain/workflow";

// ── shared plain types for the UI ──────────────────────
export type UserLite = { id: string; name: string; username: string; roles: string[] };
export type ItemRow = {
  id: string;
  projectId: string;
  projectCode?: string;
  projectName?: string;
  parentId: string | null;
  parentTitle?: string | null;
  type: "task" | "subtask";
  title: string;
  description: string;
  priority: "low" | "medium" | "high" | "critical";
  assigneeId: string | null;
  estimateHours: number;
  status: Status;
  qaRequired: boolean;
  qaCycles: number;
  submissionCount: number;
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

async function toRows(items: Record<string, unknown>[]): Promise<ItemRow[]> {
  const ids = items.map((i) => i._id as Types.ObjectId);
  // BUG-08: independent lookups in parallel.
  const [mins, parents, issueRows, admin, parentDocs] = await Promise.all([
    itemMinutes(ids),
    WorkItem.find({ parentId: { $in: ids }, isProposed: false }, { parentId: 1 }).lean(),
    ids.length ? Issue.find({ workItemId: { $in: ids } }, { workItemId: 1, status: 1 }).lean() : Promise.resolve([]),
    adminName(),
    WorkItem.find({ _id: { $in: items.map((i) => i.parentId).filter(Boolean) } }, { origin: 1, requestedBy: 1, requestedAt: 1, addedViaCrId: 1, createdAt: 1 }).lean(),
  ]);
  const parentSet = new Set(parents.map((p) => p.parentId!.toString()));
  const issuesOf = (id: string) => {
    const c = issueCounts(issueRows.filter((r) => r.workItemId.toString() === id).map((r) => r.status as IssueStatus));
    return { total: c.total, unresolved: c.unresolved, awaitingRetest: c.awaitingRetest };
  };
  const parentOf = new Map(parentDocs.map((p) => [p._id.toString(), p]));
  return items.map((i) => {
    const m = mins.get(String(i._id));
    const req = originFor(i as Parameters<typeof originFor>[0], i.parentId ? (parentOf.get(String(i.parentId)) as Parameters<typeof originFor>[1]) : null, admin);
    return { ...serialize<ItemRow>(i), ...req, issues: issuesOf(String(i._id)), loggedMin: m ? m.dev + m.rework : 0, hasSubtasks: parentSet.has(String(i._id)) };
  });
}

async function projectIdsFor(user: CurrentUser) {
  const filter = user.isAdmin ? { archived: false } : { memberIds: new Types.ObjectId(user.id), archived: false };
  return (await Project.find(filter, { _id: 1 }).lean()).map((p) => p._id);
}

async function withProjectInfo(rows: ItemRow[]) {
  const projects = await Project.find({ _id: { $in: [...new Set(rows.map((r) => r.projectId))] } }, { code: 1, name: 1 }).lean();
  const parents = await WorkItem.find({ _id: { $in: rows.map((r) => r.parentId).filter(Boolean) } }, { title: 1 }).lean();
  const pm = new Map(projects.map((p) => [p._id.toString(), p]));
  const parm = new Map(parents.map((p) => [p._id.toString(), p.title]));
  return rows.map((r) => ({ ...r, projectCode: pm.get(r.projectId)?.code, projectName: pm.get(r.projectId)?.name, parentTitle: r.parentId ? parm.get(r.parentId) ?? null : null }));
}

// ── running timer (for the global bar) ─────────────────
export type RunningTimer = { itemId: string; title: string; projectId: string; projectCode: string; kind: "dev" | "rework" | "qa"; startedAt: string } | null;

export async function runningTimer(user: CurrentUser): Promise<RunningTimer> {
  await connectDb();
  const log = await getRunningLog(user.id);
  if (!log) return null;
  const [item, project] = await Promise.all([
    WorkItem.findById(log.workItemId, { title: 1 }).lean(),
    Project.findById(log.projectId, { code: 1 }).lean(),
  ]);
  return { itemId: log.workItemId.toString(), title: item?.title ?? "", projectId: log.projectId.toString(), projectCode: project?.code ?? "", kind: log.kind as "dev", startedAt: log.startedAt.toISOString() };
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
  const { timezone } = await getSettings();
  const today = workDateOf(new Date(), timezone);
  const projectIds = await projectIdsFor(user);
  const items = await WorkItem.find({ assigneeId: user.id, projectId: { $in: projectIds }, status: { $nin: FINISHED } }).sort({ createdAt: 1 }).lean();
  const rank = { critical: 0, high: 1, medium: 2, low: 3 } as const;
  const rows = (await withProjectInfo(await toRows(items))).filter((r) => !r.hasSubtasks).sort((a, b) => rank[a.priority] - rank[b.priority]);
  const [waitingOn, requestedFromMe] = await Promise.all([
    depRows({ requesterId: user.id, status: { $ne: "resolved" } }),
    depRows({ providerId: user.id, status: { $ne: "resolved" } }),
  ]);
  return {
    items: rows,
    waitingOn,
    requestedFromMe,
    todayMin: await minutesFor(user.id, today, today),
    weekMin: await minutesFor(user.id, weekStart(today), today),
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
  providerId: string;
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
    providerName: un.get(d.providerId.toString()) ?? "",
  }));
}

// ── QA home ────────────────────────────────────────────
export async function qaHome(user: CurrentUser) {
  await connectDb();
  const projectIds = await projectIdsFor(user);
  const ready = await WorkItem.find({ projectId: { $in: projectIds }, status: "ready_for_qa" }).sort({ updatedAt: 1 }).lean();
  const inQa = await WorkItem.find({ projectId: { $in: projectIds }, status: "in_qa", ...(user.isAdmin ? {} : { qaUserId: user.id }) }).lean();
  const failedSubs = await Submission.find({ "qa.userId": new Types.ObjectId(user.id), "qa.result": "fail" }).sort({ "qa.at": -1 }).limit(10).lean();
  const failedItems = await WorkItem.find({ _id: { $in: failedSubs.map((s) => s.workItemId) } }).lean();
  const devs = await developerIdsOf(ready.map((r) => r._id));
  const queue = (await withProjectInfo(await toRows(ready))).filter((r) => canQaItem(user, { ...r, developerIds: devs.get(r.id) ?? [] }));
  return {
    queue,
    inQa: await withProjectInfo(await toRows(inQa)),
    recentlyFailed: (await withProjectInfo(await toRows(failedItems))).map((r) => ({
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

export async function projectCards(user: CurrentUser): Promise<ProjectCard[]> {
  await connectDb();
  const filter = user.isAdmin ? { archived: false } : { memberIds: new Types.ObjectId(user.id), archived: false };
  const projects = await Project.find(filter).sort({ deadline: 1 }).lean();
  const ids = projects.map((p) => p._id);
  const items = await WorkItem.find({ projectId: { $in: ids }, isProposed: false }, { projectId: 1, parentId: 1, estimateHours: 1, status: 1 }).lean();
  const parentIds = new Set(items.filter((i) => i.parentId).map((i) => i.parentId!.toString()));
  const leaves = items.filter((i) => !parentIds.has(i._id.toString()));
  const mins = await itemMinutes(leaves.map((l) => l._id));
  const health = (await getProjection()).projects;
  const deps = await Dependency.aggregate<{ _id: Types.ObjectId; n: number }>([
    { $match: { projectId: { $in: ids }, status: { $ne: "resolved" } } },
    { $group: { _id: "$projectId", n: { $sum: 1 } } },
  ]);
  return projects.map((p) => {
    const mine = leaves.filter((l) => l.projectId.equals(p._id));
    const m = (i: (typeof mine)[number]) => mins.get(i._id.toString());
    return {
      ...serialize<ProjectCard>({ ...p, dateHistory: undefined }),
      estimateHours: mine.reduce((s, i) => s + (i.estimateHours ?? 0), 0),
      doneHours: mine.filter((i) => isFinished(i.status)).reduce((s, i) => s + (i.estimateHours ?? 0), 0),
      loggedMin: mine.reduce((s, i) => s + (m(i)?.dev ?? 0) + (m(i)?.rework ?? 0), 0),
      itemCount: mine.length,
      doneCount: mine.filter((i) => isFinished(i.status)).length,
      openDeps: deps.find((d) => d._id.equals(p._id))?.n ?? 0,
      health: health[p._id.toString()]?.health ?? null,
      projectedFinish: health[p._id.toString()]?.finish ?? null,
    };
  });
}

export async function projectDetail(user: CurrentUser, id: string) {
  await connectDb();
  if (!Types.ObjectId.isValid(id)) throw new UserError("Not found.");
  const p = await assertCanView(user, id);
  const items = await WorkItem.find({ projectId: p._id }).sort({ queueOrder: 1, createdAt: 1 }).lean();
  const rows = await toRows(items);
  const members = await User.find({ _id: { $in: p.memberIds ?? [] } }, { name: 1, username: 1, roles: 1 }).sort({ name: 1 }).lean();
  const card = (await projectCards(user)).find((c) => c.id === id);
  const admin = await adminName();
  return {
    project: {
      ...serialize<ProjectCard & { dateHistory: { field: string; from: string; to: string; reason: string; by: string; at: string }[] }>(p),
      requestedBy: (p.requestedBy as string | null)?.trim() || admin,
      requestedAt: new Date((p.requestedAt as Date | null) ?? (p.createdAt as Date)).toISOString(),
    },
    stats: card,
    items: rows,
    members: serialize<UserLite[]>(members),
    requesters: await knownRequesters(),
    adminName: admin,
  };
}

// ── Item detail (drawer) ───────────────────────────────
export async function itemDetail(user: CurrentUser, id: string) {
  await connectDb();
  if (!Types.ObjectId.isValid(id)) throw new UserError("Not found.");
  const item = await WorkItem.findById(id).lean();
  if (!item) throw new UserError("That item no longer exists.");
  const project = await assertCanView(user, item.projectId);
  const { timezone } = await getSettings();
  const [subtasks, submissions, deps, comments, acts, logs, parent] = await Promise.all([
    WorkItem.find({ parentId: item._id }).sort({ createdAt: 1 }).lean(),
    Submission.find({ workItemId: item._id }).sort({ number: -1 }).lean(),
    depRows({ workItemId: item._id }),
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
  const report = taskTimeReport(
    closed.map((l) => ({ workItemId: String(l.workItemId), startedAt: l.startedAt, endedAt: l.endedAt!, durationMin: l.durationMin, kind: l.kind, submissionNumber: l.submissionNumber })),
    item.estimateHours ?? 0,
    timezone,
  );
  const assigneeId = item.assigneeId?.toString() ?? null;
  const qaSubj = { assigneeId, developerIds: [...new Set(submissions.map((s) => s.developerId?.toString()).filter((d): d is string => !!d))] };
  // BUG-08: these lookups don't depend on each other, so run them in one round.
  const [[row], subtaskRows, proj, siblings, blockers, users, requesters, admin, issues] = await Promise.all([
    toRows([item]),
    toRows(subtasks),
    getProjection(),
    user.isAdmin ? WorkItem.find({ projectId: item.projectId, _id: { $ne: item._id }, isProposed: false }, { title: 1, status: 1, parentId: 1 }).sort({ createdAt: 1 }).lean() : Promise.resolve([]),
    WorkItem.find({ _id: { $in: item.blockedByItemIds ?? [] } }, { title: 1, status: 1 }).lean(),
    allUsersLite(),
    user.isAdmin ? knownRequesters() : Promise.resolve([] as string[]),
    adminName(),
    issueViews({ workItemId: item._id }),
  ]);
  return {
    item: { ...row, parentTitle: parent?.title ?? null, projectCode: project.code, projectName: project.name },
    subtasks: subtaskRows,
    submissions: serialize<SubmissionView[]>(submissions),
    dependencies: deps,
    comments: serialize<{ id: string; authorId: string; body: string; createdAt: string; editedAt?: string | null }[]>(comments),
    activity: serialize<{ id: string; actorId: string; text: string; createdAt: string }[]>(acts),
    segments: serialize<{ id: string; userId: string; kind: string; startedAt: string; endedAt: string | null; durationMin: number; pauseReason: string | null; source: string; needsReview: boolean }[]>(logs),
    report,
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
      fixIssues: canWorkOnItem(user, { assigneeId }),
      qaIssues: canQaItem(user, qaSubj),
      logIssue: canQaItem(user, qaSubj) && ((item.status === "in_qa" && (user.isAdmin || item.qaUserId?.toString() === user.id)) || item.status === "ready_for_prod"),
      work: canWorkOnItem(user, { assigneeId }),
      raise: !!assigneeId && assigneeId === user.id,
      qa: canQaItem(user, qaSubj) && item.status === "ready_for_qa",
      recordQa: item.status === "in_qa" && (user.isAdmin || item.qaUserId?.toString() === user.id),
      admin: user.isAdmin,
      propose: !user.isAdmin && item.type === "task" && assigneeId === user.id,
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
  if (kind === "user") return user.isAdmin ? ((await User.findById(id, { name: 1 }).lean())?.name ?? null) : null;
  const p = await Project.findById(id, { name: 1, memberIds: 1 }).lean();
  if (!p || !(user.isAdmin || (p.memberIds ?? []).some((m: Types.ObjectId) => m.equals(user.id)))) return null;
  return p.name;
}

// ── Admin dashboard ────────────────────────────────────
export async function adminDashboard(user: CurrentUser) {
  await connectDb();
  const { timezone } = await getSettings();
  const today = workDateOf(new Date(), timezone);
  const users = await User.find({ isActive: true }, { name: 1, username: 1, roles: 1, capacityHoursPerDay: 1 }).sort({ name: 1 }).lean();
  const running = await TimeLog.find({ endedAt: null, source: "timer" }).lean();
  const todayLogs = await TimeLog.find({ workDate: today, approvalStatus: "approved" }).lean();
  const runItems = await WorkItem.find({ _id: { $in: running.map((r) => r.workItemId) } }, { title: 1, projectId: 1 }).lean();
  const now = Date.now();

  const people = users
    .filter((u) => !(u.roles ?? []).includes("admin") || todayLogs.some((l) => l.userId.equals(u._id)))
    .map((u) => {
      const run = running.find((r) => r.userId.equals(u._id));
      const doneMin = todayLogs.filter((l) => l.userId.equals(u._id) && l.endedAt).reduce((s, l) => s + l.durationMin, 0);
      const liveMin = run ? Math.round((now - run.startedAt.getTime()) / 60000) : 0;
      const item = run ? runItems.find((i) => i._id.equals(run.workItemId)) : null;
      return {
        id: u._id.toString(),
        name: u.name,
        capacityMin: (u.capacityHoursPerDay ?? 8) * 60,
        todayMin: doneMin + liveMin,
        state: run ? ("working" as const) : doneMin > 0 ? ("break" as const) : ("offline" as const),
        current: item ? { itemId: item._id.toString(), projectId: item.projectId.toString(), title: item.title, kind: run!.kind, startedAt: run!.startedAt.toISOString() } : null,
      };
    });

  // Needs attention
  const leaves = await WorkItem.find({ status: { $nin: FINISHED }, isProposed: false, estimateHours: { $gt: 0 } }).lean();
  const mins = await itemMinutes(leaves.map((l) => l._id));
  const overEstimate = (await withProjectInfo(await toRows(leaves)))
    .filter((r) => !r.hasSubtasks && r.loggedMin > r.estimateHours * 60)
    .map((r) => ({ ...r, loggedMin: (mins.get(r.id)?.dev ?? 0) + (mins.get(r.id)?.rework ?? 0) }));
  const staleDeps = await depRows({ status: { $ne: "resolved" }, createdAt: { $lt: new Date(now - 2 * 86_400_000) } });
  // BUG-48: blocked work and fixes waiting for a retest also need someone to act.
  const retestIds = await Issue.distinct("workItemId", { status: "fixed" });
  const stuck = await withProjectInfo(await toRows(await WorkItem.find({ isProposed: false, $or: [{ status: "blocked" }, { _id: { $in: retestIds }, status: { $nin: FINISHED } }] }).lean()));
  const blocked = stuck.filter((r) => r.status === "blocked");
  const retest = stuck.filter((r) => r.status !== "blocked" && r.issues.awaitingRetest > 0);
  const reviewLogs = await TimeLog.find({ needsReview: true }).sort({ startedAt: -1 }).limit(20).lean();
  const proposed = await withProjectInfo(await toRows(await WorkItem.find({ isProposed: true }).lean()));
  const userName = new Map(users.map((u) => [u._id.toString(), u.name]));
  const reviewItems = await WorkItem.find({ _id: { $in: reviewLogs.map((l) => l.workItemId) } }, { title: 1, projectId: 1 }).lean();

  return {
    projects: await projectCards(user),
    people,
    overEstimate,
    staleDeps,
    blocked,
    retest,
    openDeps: await depRows({ status: { $ne: "resolved" } }),
    needsReview: reviewLogs.map((l) => ({
      id: l._id.toString(),
      userName: userName.get(l.userId.toString()) ?? "",
      itemTitle: reviewItems.find((i) => i._id.equals(l.workItemId))?.title ?? "",
      href: `/projects/${l.projectId}?item=${l.workItemId}`,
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
  if (!user.isAdmin && targetUserId !== user.id) throw new UserError("You can only see your own reports.");
  const target = await User.findById(targetUserId, { name: 1, capacityHoursPerDay: 1 }).lean();
  if (!target) throw new UserError("User not found.");
  const { timezone } = await getSettings();
  const logs = await TimeLog.find({ userId: target._id, workDate: date, approvalStatus: "approved" }).sort({ startedAt: 1 }).lean();
  const now = new Date();
  const closed = logs.map((l) => ({
    workItemId: l.workItemId.toString(),
    startedAt: l.startedAt,
    endedAt: l.endedAt ?? now,
    durationMin: l.endedAt ? l.durationMin : Math.round((now.getTime() - l.startedAt.getTime()) / 60000),
    pauseReason: l.pauseReason,
    kind: l.kind,
    source: l.source as string,
    running: !l.endedAt,
  }));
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
