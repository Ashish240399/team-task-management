import "server-only";
import { canViewAll, isReadOnly } from "@/lib/domain/permissions";
import { FINISHED, isFinished } from "@/lib/domain/workflow";
import { Types } from "mongoose";
import { connectDb } from "./db";
import { AuditLog, Baseline, ChangeRequest, Dependency, Issue, Leave, Project, Settings, Sprint, Submission, TimeCorrection, TimeLog, User, WorkItem } from "./models";
import { UserError, type CurrentUser } from "./auth";
import { serialize } from "./serialize";
import { proposalContext } from "./proposals";
import { calendars, getProjection } from "./planning";
import { getSettings, assertCanView } from "./work";
import { itemMinutes, adminName, issueViews, approvedLeafItems } from "./queries";
import { lateSummary, originFor } from "@/lib/domain/origin";
import { computeMetrics, type MetricItem, type Metrics } from "@/lib/domain/metrics";
import { auditChanges } from "@/lib/domain/audit-view";
import { buildTimesheet } from "@/lib/domain/timesheet";
import { workload } from "@/lib/domain/workload";
import { addDays, capacityBetween, daysBetween } from "@/lib/domain/capacity";
import { workDateOf, startOfWorkDate } from "@/lib/domain/time";
import { healthFor, type Health } from "@/lib/domain/projection";
import { itemVisibilityFilter } from "./item-access";

// ── plan / projection for one project ──────────────────
export async function projectPlan(user: CurrentUser, projectId: string) {
  await connectDb();
  await assertCanView(user, projectId);
  const proj = await getProjection();
  const p = await Project.findById(projectId).lean();
  if (!p) throw new UserError("Project not found.");
  const [crs, baselines] = await Promise.all([
    canViewAll(user) || user.isQa ? ChangeRequest.find({ projectId }).sort({ appliedAt: -1 }).lean() : Promise.resolve([]),
    canViewAll(user) || user.isQa ? Baseline.find({ projectId }, { items: 0 }).sort({ version: 1 }).lean() : Promise.resolve([]),
  ]);
  const items: Record<string, { start: string | null; finish: string | null; overEstimate: boolean; remainingHours: number }> = {};
  for (const [id, v] of Object.entries(proj.items)) {
    const item = proj.input.items.find((i) => i.id === id);
    if (item?.projectId === projectId && (canViewAll(user) || user.isQa || item.assigneeId === user.id)) items[id] = v;
  }
  const scopedFinish = Object.values(items).map((i) => i.finish).filter((d): d is string => !!d).sort().at(-1) ?? null;
  const scoped = !canViewAll(user) && !user.isQa;
  return {
    today: proj.input.today,
    finish: scoped ? scopedFinish : proj.projects[projectId]?.finish ?? null,
    health: scoped ? healthFor(scopedFinish, p.deadline.toISOString().slice(0, 10), proj.input.settings.deadlineBufferDays) : (proj.projects[projectId]?.health ?? "on_track") as Health,
    items,
    changeRequests: serialize<{ id: string; title: string; reason: string; origin: string | null; requestedBy: string | null; requestedAt: string | null; changes: { kind: string; title?: string; itemId?: string; estimateHours?: number }[]; appliedAt: string; baselineFrom: number; baselineTo: number; finishBefore: string | null; finishAfter: string | null; hoursBefore: number; hoursAfter: number }[]>(crs),
    baselines: serialize<{ id: string; version: number; totalHours: number; projectedFinish: string | null; createdAt: string; deadline: string }[]>(baselines),
  };
}

export async function healthByProject() {
  const proj = await getProjection();
  return proj.projects;
}

// ── workload & queues ──────────────────────────────────
export async function workloadNext2Weeks() {
  const proj = await getProjection();
  const { input } = proj;
  const people = input.people.filter((p) => !p.roles.includes("admin") && !isReadOnly(p));
  return workload({
    today: input.today,
    days: 14,
    holidays: input.holidays,
    people,
    remaining: input.items.filter((i) => i.assigneeId && !isFinished(i.status)).map((i) => ({ assigneeId: i.assigneeId!, hours: proj.items[i.id]?.remainingHours ?? 0 })),
    allocation: proj.allocation,
  });
}

export async function personQueues() {
  await connectDb();
  const proj = await getProjection();
  const { input } = proj;
  const codes = new Map(input.projects.map((p) => [p.id, p.code]));
  const titles = new Map(input.allItems.map((i) => [i._id.toString(), { title: i.title, priority: i.priority, status: i.status }]));
  return input.people
    .filter((p) => !p.roles.includes("admin") && !isReadOnly(p))
    .map((p) => ({
      id: p.id,
      name: p.name,
      items: input.items
        .filter((i) => i.assigneeId === p.id && !isFinished(i.status))
        .map((i) => ({ id: i.id, projectId: i.projectId, projectCode: codes.get(i.projectId) ?? "", ...titles.get(i.id)!, queueOrder: i.queueOrder, estimateHours: i.estimateHours, ...proj.items[i.id] }))
        .sort((a, b) => (a.start ?? "9").localeCompare(b.start ?? "9") || (a.finish ?? "9").localeCompare(b.finish ?? "9")),
    }));
}

// ── metrics & scorecard (§5.11, RPT-7) ─────────────────
async function metricsForUsers(userIds: string[], from: string, to: string) {
  const { timezone, withinEstimateTolerancePct } = await getSettings();
  const start = startOfWorkDate(from, timezone);
  const end = startOfWorkDate(addDays(to, 1), timezone);
  const ids = userIds.map((u) => new Types.ObjectId(u));
  const [done, logs, deps, cal] = await Promise.all([
    WorkItem.find({ assigneeId: { $in: ids }, status: { $in: FINISHED }, completedAt: { $gte: start, $lt: end } }).lean(),
    TimeLog.find({ userId: { $in: ids }, workDate: { $gte: from, $lte: to }, approvalStatus: "approved", endedAt: { $ne: null } }, { userId: 1, kind: 1, durationMin: 1 }).lean(),
    Dependency.find({ $or: [{ requesterId: { $in: ids } }, { providerId: { $in: ids } }], createdAt: { $gte: start, $lt: end } }).lean(),
    calendars(),
  ]);
  const mins = await itemMinutes(done.map((d) => d._id));
  const subs = await Submission.find({ workItemId: { $in: done.map((d) => d._id) } }, { workItemId: 1, number: 1, "qa.result": 1 }).lean();
  const at = (events: { status?: string | null; at?: Date | null }[], s: string) => events.find((e) => e.status === s)?.at?.getTime() ?? null;
  const out = new Map<string, Metrics>();
  for (const uid of userIds) {
    const items: MetricItem[] = done
      .filter((d) => d.assigneeId?.toString() === uid)
      .map((d) => ({
        estimateHours: d.estimateHours ?? 0,
        devMin: mins.get(d._id.toString())?.dev ?? 0,
        reworkMin: mins.get(d._id.toString())?.rework ?? 0,
        status: d.status,
        submissions: subs.filter((s) => s.workItemId.equals(d._id)).map((s) => ({ number: s.number, qaResult: (s as { qa?: { result?: string } }).qa?.result ?? "pending" })),
      }));
    const mine = logs.filter((l) => l.userId.toString() === uid);
    const person = cal.people.find((p) => p.id === uid);
    const m = computeMetrics({
      userId: uid,
      items,
      deps: deps.map((d) => ({
        requesterId: d.requesterId.toString(),
        providerId: d.providerId?.toString() ?? null,
        keepWorking: d.keepWorking,
        createdAt: (d.createdAt as Date).getTime(),
        ackAt: at(d.events, "acknowledged"),
        deliveredAt: at(d.events, "delivered"),
        resolvedAt: at(d.events, "resolved"),
      })),
      workedMin: mine.reduce((s, l) => s + l.durationMin, 0),
      capacityHours: person ? capacityBetween(from, to, person, cal.holidays) : 0,
      tolerancePct: withinEstimateTolerancePct,
      now: Date.now(),
    });
    // Rework hours: all rework logged in the period (not only on finished items).
    m.reworkHours = Math.round((mine.filter((l) => l.kind === "rework").reduce((s, l) => s + l.durationMin, 0) / 60) * 10) / 10;
    out.set(uid, m);
  }
  return out;
}

export async function metricsFor(user: CurrentUser, userId: string, from: string, to: string) {
  await connectDb();
  if (!canViewAll(user) && userId !== user.id) throw new UserError("You can only see your own metrics.");
  return (await metricsForUsers([userId], from, to)).get(userId)!;
}

export async function scorecard(from: string, to: string) {
  await connectDb();
  const len = daysBetween(from, to) + 1;
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(len - 1));
  // BUG-04: admins appear when they logged time in either period.
  const adminIds = (await TimeLog.distinct("userId", { workDate: { $gte: prevFrom, $lte: to }, approvalStatus: "approved", endedAt: { $ne: null } })) as Types.ObjectId[];
  const users = await User.find({ isActive: true, $or: [{ roles: { $nin: ["admin", "product_manager"] } }, { _id: { $in: adminIds } }] }, { name: 1, roles: 1 }).sort({ name: 1 }).lean();
  const ids = users.map((u) => u._id.toString());
  const [cur, prev] = await Promise.all([metricsForUsers(ids, from, to), metricsForUsers(ids, prevFrom, prevTo)]);
  return { prevFrom, prevTo, rows: users.map((u) => ({ id: u._id.toString(), name: u.name, roles: u.roles, current: cur.get(u._id.toString())!, previous: prev.get(u._id.toString())! })) };
}

// ── timesheet (RPT-3) ──────────────────────────────────
export async function timesheet(user: CurrentUser, from: string, to: string, onlyUserId?: string) {
  await connectDb();
  const { timezone } = await getSettings();
  const cal = await calendars();
  // BUG-61: the profile's Timesheet link shows just that person.
  const visible = cal.people.filter((p) => (canViewAll(user) ? !onlyUserId || p.id === onlyUserId : p.id === user.id));
  const logs = await TimeLog.find({ userId: { $in: visible.map((p) => p.id) }, workDate: { $gte: from, $lte: to }, approvalStatus: "approved", endedAt: { $ne: null } }, { userId: 1, workDate: 1, durationMin: 1 }).lean();
  // BUG-04: admins are listed only when they logged time in the range.
  const logged = new Set(logs.map((l) => l.userId.toString()));
  const people = visible.filter((p) => !canViewAll(user) || onlyUserId || (!p.roles.includes("admin") && !isReadOnly(p)) || logged.has(p.id));
  const created = new Map((await User.find({ _id: { $in: people.map((p) => p.id) } }, { createdAt: 1 }).lean()).map((u) => [u._id.toString(), u.createdAt as Date | undefined]));
  const withJoin = people.map((p) => {
    const c = created.get(p.id);
    return { ...p, joinedOn: c ? workDateOf(c, timezone) : undefined };
  });
  return buildTimesheet({ from, to, today: workDateOf(new Date(), timezone), holidays: cal.holidays, people: withJoin, logs: logs.map((l) => ({ userId: l.userId.toString(), workDate: l.workDate, durationMin: l.durationMin })) });
}

// ── project & QA-loop report (RPT-5, RPT-6) ────────────
export async function projectReport(user: CurrentUser, projectId: string) {
  await connectDb();
  const p = await assertCanView(user, projectId);
  const items = await WorkItem.find({ projectId, isProposed: false, ...itemVisibilityFilter(user) }).sort({ createdAt: 1 }).lean();
  const leaves = await approvedLeafItems(items);
  const [mins, subs, users, sprints] = await Promise.all([
    itemMinutes(leaves.map((l) => l._id)),
    Submission.find({ projectId, workItemId: { $in: leaves.map((i) => i._id) } }).sort({ workItemId: 1, number: 1 }).lean(),
    User.find({}, { name: 1 }).lean(),
    Sprint.find({ projectId }, { name: 1 }).lean(),
  ]);
  const name = (id?: Types.ObjectId | null) => (id ? users.find((u) => u._id.equals(id))?.name ?? "" : "");
  const admin = await adminName();
  const rows = leaves.map((i) => {
    const m = mins.get(i._id.toString()) ?? { dev: 0, rework: 0, qa: 0 };
    const actual = m.dev + m.rework;
    const est = (i.estimateHours ?? 0) * 60;
    return {
      id: i._id.toString(),
      title: i.title,
      sprintId: i.sprintId?.toString() ?? null,
      sprintName: sprints.find((s) => String(s._id) === String(i.sprintId))?.name ?? "",
      assignee: name(i.assigneeId),
      status: i.status,
      branch: i.branch ?? "",
      estimateMin: est,
      devMin: m.dev,
      reworkMin: m.rework,
      qaMin: m.qa,
      actualMin: actual,
      variancePct: est ? Math.round(((actual - est) / est) * 100) : 0,
      qaFails: subs.filter((s) => s.workItemId.equals(i._id) && s.qa?.result === "fail").length,
      addedMidProject: !!i.addedViaCrId,
      ...originFor(i as Parameters<typeof originFor>[0], i.parentId ? (items.find((x) => x._id.equals(i.parentId!)) as Parameters<typeof originFor>[1]) : null, admin),
    };
  });
  const late = lateSummary(rows.map((r) => ({ origin: r.origin, requestedBy: r.requestedBy, estimateHours: r.estimateMin / 60, loggedMin: r.actualMin })));
  const loop = subs.map((s) => ({
    itemId: s.workItemId.toString(),
    itemTitle: items.find((i) => i._id.equals(s.workItemId))?.title ?? "",
    sprintName: sprints.find((sprint) => String(sprint._id) === String(items.find((i) => i._id.equals(s.workItemId))?.sprintId))?.name ?? "",
    branch: items.find((i) => i._id.equals(s.workItemId))?.branch ?? "",
    number: s.number,
    developer: name(s.developerId),
    submittedAt: s.submittedAt.toISOString(),
    commits: (s.commits as { url?: string | null; commitId?: string | null; repo?: string | null; description?: string | null }[]).map((c): { url: string; commitId: string; repo: string; description: string } => ({ url: c.url ?? "", commitId: c.commitId ?? "", repo: c.repo ?? "", description: c.description ?? "" })),
    fixDescription: s.fixDescription ?? null,
    qaResult: s.qa?.result ?? "pending",
    qaReason: s.qa?.reason ?? null,
    qaBy: name(s.qa?.userId),
  }));
  const issues = await issueViews({ projectId: p._id, workItemId: { $in: items.map((i) => i._id) } });
  return { project: { id: p._id.toString(), name: p.name, code: p.code }, rows, loop, late, issues };
}

// ── approvals (screen 17) ──────────────────────────────
export async function approvals() {
  await connectDb();
  const [manual, corrections, proposed, review, dateChanges] = await Promise.all([
    TimeLog.find({ source: "manual", approvalStatus: "pending" }).sort({ startedAt: -1 }).lean(),
    TimeCorrection.find({ status: "pending" }).sort({ createdAt: -1 }).lean(),
    WorkItem.find({ isProposed: true }).sort({ createdAt: -1 }).lean(),
    TimeLog.find({ needsReview: true }).sort({ startedAt: -1 }).lean(),
    WorkItem.find({ "dateChangeRequest.id": { $exists: true } }).sort({ "dateChangeRequest.requestedAt": 1 }).lean(),
  ]);
  const itemIds = [...manual, ...corrections, ...review].map((x) => x.workItemId);
  const parentIds = proposed.map((p) => p.parentId).filter(Boolean);
  const [items, users, sprints, projects] = await Promise.all([
    WorkItem.find({ _id: { $in: [...itemIds, ...parentIds] } }, { title: 1, projectId: 1 }).lean(),
    User.find({}, { name: 1 }).lean(),
    Sprint.find({ _id: { $in: [...proposed, ...dateChanges].map((p) => p.sprintId) } }).lean(),
    Project.find({ _id: { $in: [...proposed, ...dateChanges].map((p) => p.projectId) } }, { name: 1 }).lean(),
  ]);
  const title = (id: unknown) => items.find((i) => i._id.equals(id as Types.ObjectId))?.title ?? "";
  const proj = (id: unknown) => items.find((i) => i._id.equals(id as Types.ObjectId))?.projectId.toString() ?? "";
  const name = (id: unknown) => users.find((u) => u._id.equals(id as Types.ObjectId))?.name ?? "";
  return {
    manual: manual.map((l) => ({ id: l._id.toString(), user: name(l.userId), itemId: l.workItemId.toString(), projectId: l.projectId.toString(), item: title(l.workItemId), startedAt: l.startedAt.toISOString(), endedAt: l.endedAt!.toISOString(), durationMin: l.durationMin, reason: l.reason ?? "" })),
    dateChanges: dateChanges.map(item => ({ itemId: String(item._id), requestId: item.dateChangeRequest!.id, title: item.title, user: name(item.dateChangeRequest!.requestedBy), projectName: projects.find(project => String(project._id) === String(item.projectId))?.name ?? "", sprintName: sprints.find(sprint => String(sprint._id) === String(item.sprintId))?.name ?? "", currentStart: item.plannedStartDate, currentFinish: item.plannedFinishDate, requestedStart: item.dateChangeRequest!.plannedStartDate, requestedFinish: item.dateChangeRequest!.plannedFinishDate, requestedAt: item.dateChangeRequest!.requestedAt.toISOString() })),
    corrections: corrections.map((c) => ({ id: c._id.toString(), user: name(c.requesterId), itemId: c.workItemId.toString(), projectId: proj(c.workItemId), item: title(c.workItemId), originalStart: c.originalStart?.toISOString() ?? null, originalEnd: c.originalEnd?.toISOString() ?? null, requestedStart: c.requestedStart.toISOString(), requestedEnd: c.requestedEnd.toISOString(), reason: c.reason })),
    proposed: await Promise.all(proposed.map(async (p) => ({ id: p._id.toString(), title: p.title, description: p.description, estimateHours: p.estimateHours, plannedStartDate: p.plannedStartDate, plannedFinishDate: p.plannedFinishDate, request: p.proposalRequest ? { ...p.proposalRequest, title: p.proposalRequest.title ?? p.title, description: p.proposalRequest.description ?? "", estimateHours: p.proposalRequest.estimateHours ?? 0, reason: p.proposalRequest.reason ?? "" } : null, ...await proposalContext(p.parentId, p.assigneeId), user: name(p.proposedBy), projectId: p.projectId.toString(), projectName: projects.find((project) => String(project._id) === String(p.projectId))?.name ?? "", parent: title(p.parentId), sprintName: sprints.find((s) => String(s._id) === String(p.sprintId))?.name ?? "", allocation: (() => { const sprint = sprints.find((s) => String(s._id) === String(p.sprintId)); return { developmentDays: sprint?.developmentDays, qaDays: sprint?.qaDays, deploymentDays: sprint?.deploymentDays }; })(), workingDates: sprints.find((s) => String(s._id) === String(p.sprintId))?.workingDates ?? [] }))),
    review: review.map((l) => ({ id: l._id.toString(), user: name(l.userId), itemId: l.workItemId.toString(), projectId: l.projectId.toString(), item: title(l.workItemId), startedAt: l.startedAt.toISOString(), endedAt: l.endedAt?.toISOString() ?? null, durationMin: l.durationMin, workDate: l.workDate })),
  };
}

export async function approvalsCount() {
  await connectDb();
  const [a, b, c, d, e] = await Promise.all([
    TimeLog.countDocuments({ source: "manual", approvalStatus: "pending" }),
    TimeCorrection.countDocuments({ status: "pending" }),
    WorkItem.countDocuments({ isProposed: true }),
    TimeLog.countDocuments({ needsReview: true }),
    WorkItem.countDocuments({ "dateChangeRequest.id": { $exists: true } }),
  ]);
  return a + b + c + d + e;
}

// ── my pending manual entries & corrections ────────────
export async function myPendingTime(user: CurrentUser) {
  await connectDb();
  const [manual, corr] = await Promise.all([
    TimeLog.find({ userId: user.id, source: "manual", approvalStatus: "pending" }).lean(),
    TimeCorrection.find({ requesterId: user.id, status: "pending" }).lean(),
  ]);
  const items = await WorkItem.find({ _id: { $in: [...manual.map((m) => m.workItemId), ...corr.map((c) => c.workItemId)] } }, { title: 1 }).lean();
  const t = (id: Types.ObjectId) => items.find((i) => i._id.equals(id))?.title ?? "";
  return [
    ...manual.map((m) => ({ id: m._id.toString(), kind: "manual" as const, item: t(m.workItemId), durationMin: m.durationMin, at: m.startedAt.toISOString() })),
    ...corr.map((c) => ({ id: c._id.toString(), kind: "correction" as const, item: t(c.workItemId), durationMin: Math.round((c.requestedEnd.getTime() - c.requestedStart.getTime()) / 60000), at: c.requestedStart.toISOString() })),
  ];
}

// ── user profile (screen 13) ───────────────────────────
export async function userProfile(user: CurrentUser, userId: string) {
  await connectDb();
  if (!canViewAll(user) && userId !== user.id) throw new UserError("You can only see your own profile.");
  if (!Types.ObjectId.isValid(userId)) throw new UserError("User not found.");
  const u = await User.findById(userId, { passwordHash: 0, passwordEnc: 0 }).lean();
  if (!u) throw new UserError("User not found.");
  const [projects, leaves] = await Promise.all([
    Project.find({ memberIds: u._id, archived: false }, { name: 1, code: 1, status: 1 }).lean(),
    Leave.find({ userId: u._id }).sort({ from: -1 }).lean(),
  ]);
  return {
    user: serialize<{ id: string; name: string; username: string; roles: string[]; capacityHoursPerDay: number; workDays: number[]; isActive: boolean; email?: string; phone?: string }>(u),
    projects: serialize<{ id: string; name: string; code: string; status: string }[]>(projects),
    leaves: serialize<{ id: string; from: string; to: string; note: string }[]>(leaves),
  };
}

// ── settings, holidays, leave (screen 19) ──────────────
export async function settingsPage() {
  await connectDb();
  const [s, leaves, users] = await Promise.all([getSettings(), Leave.find({}).sort({ from: -1 }).lean(), User.find({ isActive: true, roles: { $ne: "admin" } }, { name: 1 }).sort({ name: 1 }).lean()]);
  return {
    settings: s,
    holidays: serialize<{ id: string; from: string; to: string; note: string }[]>(leaves.filter((l) => !l.userId)),
    leaves: leaves.filter((l) => l.userId).map((l) => ({ id: l._id.toString(), from: l.from, to: l.to, note: l.note, userId: l.userId!.toString(), name: users.find((u) => u._id.equals(l.userId!))?.name ?? "" })),
    people: users.map((u) => ({ id: u._id.toString(), name: u.name })),
  };
}

// ── audit log (screen 20) ──────────────────────────────
export async function auditLog(filter: { entity?: string; page?: number }) {
  await connectDb();
  const q = filter.entity ? { entity: filter.entity } : {};
  const page = Math.max(1, filter.page ?? 1);
  const size = 50;
  const [rows, total, entities] = await Promise.all([
    AuditLog.find(q).sort({ at: -1 }).skip((page - 1) * size).limit(size).lean(),
    AuditLog.countDocuments(q),
    AuditLog.distinct("entity"),
  ]);
  // BUG-17: name the record each row is about.
  const idsOf = (kinds: string[]) => rows.filter((r) => kinds.includes(r.entity) && r.entityId && Types.ObjectId.isValid(r.entityId)).map((r) => new Types.ObjectId(r.entityId!));
  const [users, items, projects, crs, issues] = await Promise.all([
    User.find({ _id: { $in: [...rows.map((r) => r.actorId), ...idsOf(["user", "credential"])] } }, { name: 1 }).lean(),
    WorkItem.find({ _id: { $in: idsOf(["workItem", "timer", "submission", "qa", "issue"]) } }, { title: 1 }).lean(),
    Project.find({ _id: { $in: idsOf(["project"]) } }, { name: 1 }).lean(),
    ChangeRequest.find({ _id: { $in: idsOf(["changeRequest"]) } }, { title: 1 }).lean(),
    Issue.find({ _id: { $in: idsOf(["issue"]) } }, { number: 1, title: 1 }).lean(),
  ]);
  const names = new Map<string, string>([
    ...users.map((u) => [u._id.toString(), u.name] as [string, string]),
    ...items.map((i) => [i._id.toString(), i.title] as [string, string]),
    ...projects.map((p) => [p._id.toString(), p.name] as [string, string]),
    ...crs.map((c) => [c._id.toString(), c.title] as [string, string]),
    ...issues.map((i) => [i._id.toString(), `#${i.number} ${i.title}`] as [string, string]),
  ]);
  return {
    page,
    pages: Math.max(1, Math.ceil(total / size)),
    entities: entities.sort(),
    rows: rows.map((r) => ({
      id: r._id.toString(),
      actor: users.find((u) => u._id.equals(r.actorId))?.name ?? "",
      entity: r.entity,
      entityId: r.entityId,
      target: r.entityId ? names.get(r.entityId) ?? null : null,
      action: r.action,
      changes: auditChanges(r.before, r.after),
      at: r.at.toISOString(),
    })),
  };
}

export async function settingsDoc() {
  await connectDb();
  return Settings.findOne({ key: "global" }).lean();
}
