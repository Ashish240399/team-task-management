import "server-only";
import { z } from "zod";
import { getItemDetailAction, getRunningTimerAction } from "@/app/actions/work";
import { run } from "@/server/action";
import { adminActor } from "@/server/auth";
import { dailyWorkReport, notificationsFor } from "@/server/queries";
import { auditLog, projectPlan, projectReport, scorecard, timesheet, workloadNext2Weeks } from "@/server/insights";
import { isCalendarDate } from "@/lib/domain/sprints";
import type { Metrics, Sampled } from "@/lib/domain/metrics";
import { defineOperation, type OperationDefinition } from "./operation-definition";
import { projectOperations } from "./operations-projects";
import { fileStatusOperation } from "./file-statuses";
import { workOperations } from "./operations-work";
import { accessOperations } from "./operations-access";
import { csvReportOperations } from "./report-download";

const recordId = z.string().regex(/^[a-f\d]{24}$/i, "Choose an existing record");
const date = z.string().refine(isCalendarDate, "Choose a valid calendar date").meta({ format: "date" });
const page = z.number().int().min(1).max(10000).default(1);
const dateRange = z.object({ from: date, to: date, page }).strict().superRefine((value, ctx) => {
  if (value.to < value.from) ctx.addIssue({ code: "custom", path: ["to"], message: "The end date must be on or after the start date" });
  if (Date.parse(value.to) - Date.parse(value.from) > 365 * 86_400_000) ctx.addIssue({ code: "custom", path: ["to"], message: "Choose a report range of at most 366 days" });
});
const entities = ["workItem", "changeRequest", "timeLog", "timer", "submission", "qa", "issue", "project", "user", "credential", "leave", "holiday", "settings", "dependency", "queue", "export", "comment", "sprint"] as const;
const text = (value: string, limit = 200) => value.slice(0, limit);
function bounded<T, R>(rows: readonly T[], select: (row: T) => R, currentPage = 1, size = 20) {
  const offset = (currentPage - 1) * size;
  return { results: rows.slice(offset, offset + size).map(select), total: rows.length, page: currentPage, hasMore: offset + size < rows.length };
}
const sampled = ({ value, sample }: Sampled) => ({ value, sample });
function metricSummary(value: Metrics) {
  return {
    estimateAccuracy: sampled(value.estimateAccuracy), withinEstimateRate: sampled(value.withinEstimateRate),
    qaFirstPassRate: sampled(value.qaFirstPassRate), avgSubmissionsToPass: sampled(value.avgSubmissionsToPass),
    reworkHours: value.reworkHours, blockedHours: value.blockedHours, timesCausedBlock: value.timesCausedBlock,
    utilization: value.utilization,
    responsiveness: { ackHours: value.responsiveness.ackHours, deliverHours: value.responsiveness.deliverHours, sample: value.responsiveness.sample },
    throughput: { items: value.throughput.items, hours: value.throughput.hours },
  };
}

/** Report projections deliberately omit raw documents, user contact details and audit change values. */
const reportOperations: OperationDefinition[] = [
  defineOperation({
    id: "dailyReport", title: "View daily work report", readOnly: true,
    schema: z.object({ userId: recordId, date, page }).strict(),
    execute: ({ userId, date, page }) => run(async () => {
      const actor = await adminActor();
      const result = await dailyWorkReport(actor, userId, date);
      const report = result.report;
      return {
        user: { id: result.user.id, name: text(result.user.name) }, date: result.date,
        report: { workedMin: report.workedMin, breakMin: report.breakMin, breakCount: report.breakCount, capacityMin: report.capacityMin, utilizationPct: report.utilizationPct, firstStart: report.firstStart, lastStop: report.lastStop },
        tasks: bounded(report.perTask, task => ({ itemId: task.workItemId, title: text(task.title), projectId: task.projectId, projectCode: task.projectCode, minutes: task.minutes }), page),
        segments: bounded(result.segments, segment => ({ itemId: segment.workItemId, title: text(segment.title), projectId: segment.projectId, kind: segment.kind, source: segment.source, startedAt: segment.startedAt, endedAt: segment.endedAt, durationMin: segment.durationMin, running: segment.running }), page),
      };
    }),
  }),
  defineOperation({
    id: "timesheet", title: "View timesheet", readOnly: true,
    schema: dateRange.safeExtend({ userId: recordId.optional() }),
    execute: ({ from, to, userId, page }) => run(async () => {
      const actor = await adminActor();
      const result = await timesheet(actor, from, to, userId);
      return {
        from, to, days: result.days.slice(0, 31), hasMoreDays: result.days.length > 31,
        dayTotals: result.dayTotals.slice(0, 31), grandTotal: result.grandTotal,
        people: bounded(result.rows, person => ({ userId: person.userId, name: text(person.name), totalMin: person.totalMin, capacityMin: person.capacityMin, cells: person.cells.slice(0, 31).map(cell => ({ date: cell.date, minutes: cell.minutes, capacityMin: cell.capacityMin, short: cell.short })) }), page),
      };
    }),
  }),
  defineOperation({
    id: "teamScorecard", title: "View team scorecard", readOnly: true, schema: dateRange,
    execute: ({ from, to, page }) => run(async () => {
      await adminActor();
      const result = await scorecard(from, to);
      return { from, to, prevFrom: result.prevFrom, prevTo: result.prevTo, people: bounded(result.rows, person => ({ id: person.id, name: text(person.name), roles: person.roles.slice(0, 3), current: metricSummary(person.current), previous: metricSummary(person.previous) }), page) };
    }),
  }),
  defineOperation({
    id: "projectReport", title: "View project report and baselines", readOnly: true,
    schema: z.object({ projectId: recordId, page }).strict(),
    execute: ({ projectId, page }) => run(async () => {
      const actor = await adminActor();
      const [report, plan] = await Promise.all([projectReport(actor, projectId), projectPlan(actor, projectId)]);
      return {
        project: { id: report.project.id, name: text(report.project.name), code: report.project.code },
        finish: plan.finish, health: plan.health,
        items: bounded(report.rows, item => ({ id: item.id, title: text(item.title), sprintId: item.sprintId, sprintName: text(item.sprintName, 100), assignee: text(item.assignee), status: item.status, estimateMin: item.estimateMin, actualMin: item.actualMin, variancePct: item.variancePct, qaFails: item.qaFails }), page),
        qa: bounded(report.loop, entry => ({ itemId: entry.itemId, itemTitle: text(entry.itemTitle), number: entry.number, developer: text(entry.developer), submittedAt: entry.submittedAt, qaResult: entry.qaResult, qaBy: text(entry.qaBy) }), page),
        baselines: bounded(plan.baselines, baseline => ({ id: baseline.id, version: baseline.version, totalHours: baseline.totalHours, projectedFinish: baseline.projectedFinish, deadline: baseline.deadline, createdAt: baseline.createdAt }), page),
        changeRequests: bounded(plan.changeRequests, request => ({ id: request.id, title: text(request.title), origin: request.origin, requestedBy: request.requestedBy ? text(request.requestedBy) : null, requestedAt: request.requestedAt, baselineFrom: request.baselineFrom, baselineTo: request.baselineTo, hoursBefore: request.hoursBefore, hoursAfter: request.hoursAfter, finishBefore: request.finishBefore, finishAfter: request.finishAfter }), page),
      };
    }),
  }),
  defineOperation({
    id: "auditLog", title: "View audit log", readOnly: true,
    schema: z.object({ entity: z.enum(entities).optional(), page }).strict(),
    execute: ({ entity, page }) => run(async () => {
      await adminActor();
      const result = await auditLog({ entity, page });
      return { page: result.page, pages: result.pages, entities: result.entities.slice(0, 30).map(entity => text(entity, 80)), entries: bounded(result.rows, entry => ({ id: entry.id, actor: text(entry.actor), entity: text(entry.entity, 80), entityId: entry.entityId, target: entry.target ? text(entry.target) : null, action: text(entry.action, 80), at: entry.at }), 1, 50) };
    }),
  }),
  defineOperation({
    id: "workload", title: "View workload and capacity", readOnly: true,
    schema: z.object({ userId: recordId.optional(), page }).strict(),
    execute: ({ userId, page }) => run(async () => {
      await adminActor();
      const rows = await workloadNext2Weeks();
      return { windowDays: 14, people: bounded(userId ? rows.filter(person => person.id === userId) : rows, person => ({ id: person.id, name: text(person.name), remainingWorkHours: person.remainingHours, capacityHours: person.capacityHours, availableCapacityHours: Math.max(0, person.capacityHours - person.remainingHours), utilizationPercent: person.pct, over: person.over, laterWorkHours: person.laterHours }), page) };
    }),
  }),
];

const definitions = [
  fileStatusOperation,
  ...projectOperations, ...workOperations, ...accessOperations, ...reportOperations, ...csvReportOperations,
  defineOperation({
    id: "listNotificationsAction", title: "List my notifications", readOnly: true,
    schema: z.object({ isRead: z.boolean().optional(), page }).strict(),
    execute: ({ isRead, page }) => run(async () => {
      const actor = await adminActor();
      const rows = await notificationsFor(actor);
      return { notifications: bounded(isRead === undefined ? rows : rows.filter(row => row.isRead === isRead), row => ({ id: row.id, type: row.type, text: text(row.text, 1000), href: row.href, isRead: row.isRead, createdAt: row.createdAt }), page) };
    }),
  }),
  defineOperation({ id: "getItemDetailAction", title: "Read item details", schema: z.object({ itemId: recordId }).strict(), readOnly: true, execute: ({ itemId }) => getItemDetailAction(itemId) }),
  defineOperation({ id: "getRunningTimerAction", title: "Check and refresh my running timers", schema: z.object({}).strict(), readOnly: false, execute: () => getRunningTimerAction() }),
];
const byId = new Map<string, OperationDefinition>();
for (const definition of definitions) {
  if (byId.has(definition.id)) throw new Error(`Duplicate assistant operation: ${definition.id}`);
  if (!definition.execute && definition.mode !== "browser") throw new Error(`Assistant operation has no executable boundary: ${definition.id}`);
  byId.set(definition.id, definition);
}
export const adminOperations: readonly OperationDefinition[] = Object.freeze(definitions);
export function findAdminOperation(id: string): OperationDefinition | undefined { return byId.get(id); }
export function listOperationSummaries() { return adminOperations.map(({ id, title, mode, readOnly }) => ({ id, title, mode, readOnly: !!readOnly })); }
