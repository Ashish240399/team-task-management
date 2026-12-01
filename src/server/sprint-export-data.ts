import "server-only";
import mongoose, { Types } from "mongoose";
import type { CurrentUser } from "./auth";
import { connectDb } from "./db";
import { AuditLog, Project, Settings, Sprint, Submission, TimeLog, User, WorkItem } from "./models";
import { canViewAll } from "@/lib/domain/permissions";
import type { SprintHoursInput } from "@/lib/domain/sprint-hours";

export class SprintExportError extends Error {
  constructor(message: string, public readonly status = 400) { super(message); }
}

/** Read only. Scope histories by project AND current sprint item IDs; project membership is unnecessary for global viewers. */
export async function loadSprintExport(user: CurrentUser, projectId: string, sprintId: string): Promise<SprintHoursInput> {
  if (!canViewAll(user)) throw new SprintExportError("Only Admins and Product Managers can download sprint reports.", 403);
  if (!/^[a-f\d]{24}$/i.test(projectId) || !/^[a-f\d]{24}$/i.test(sprintId)) throw new SprintExportError("Choose a valid project and sprint.");
  await connectDb();
  return mongoose.connection.transaction(async session => {
    const exportedAt = new Date();
    const project = await Project.findById(projectId, { name: 1, code: 1, status: 1, startDate: 1, deadline: 1 }).session(session).lean();
    if (!project) throw new SprintExportError("Project not found.", 404);
    const sprint = await Sprint.findOne({ _id: sprintId, projectId: project._id }).session(session).lean();
    if (!sprint) throw new SprintExportError("Sprint not found in this project.", 404);
    const items = await WorkItem.find({ projectId: project._id, sprintId: sprint._id }, { title: 1, description: 1, parentId: 1, status: 1, priority: 1, assigneeId: 1, estimateHours: 1, isProposed: 1, plannedStartDate: 1, plannedFinishDate: 1, completedAt: 1, branch: 1 }).sort({ createdAt: 1, _id: 1 }).session(session).lean();
    const itemIds = items.map(item => item._id);
    // The driver does not support parallel operations inside one transaction.
    const logs = await TimeLog.find({ projectId: project._id, workItemId: { $in: itemIds } }).sort({ startedAt: 1, _id: 1 }).session(session).lean();
    const submissions = await Submission.find({ projectId: project._id, workItemId: { $in: itemIds } }).sort({ submittedAt: 1, number: 1 }).session(session).lean();
    const events = await AuditLog.find({ entityId: { $in: itemIds.map(String) }, entity: { $in: ["submission", "qa", "workItem"] }, action: { $in: ["submit", "pass", "status_override"] } }, { entityId: 1, actorId: 1, action: 1, at: 1, before: 1, after: 1 }).sort({ at: 1 }).session(session).lean();
    const settings = await Settings.findOne({ key: "global" }).session(session).lean();
    const personIds = [...new Set([
      ...items.map(item => item.assigneeId), ...logs.map(log => log.userId),
      ...submissions.flatMap(submission => [submission.developerId, submission.qa?.userId]), ...events.map(event => event.actorId),
    ].filter(Boolean).map(String))].filter(id => Types.ObjectId.isValid(id));
    const people = await User.find({ _id: { $in: personIds } }, { name: 1, username: 1 }).session(session).lean();
    const status = (value: unknown) => value && typeof value === "object" && "status" in value && typeof value.status === "string" ? value.status : undefined;
    return {
      project: { id: String(project._id), name: project.name, code: project.code, status: project.status, startDate: project.startDate, deadline: project.deadline },
      sprint: { id: String(sprint._id), projectId: String(project._id), name: sprint.name, startDate: sprint.startDate, workingDates: sprint.workingDates, durationDays: sprint.durationDays, developmentDays: sprint.developmentDays ?? undefined, qaDays: sprint.qaDays ?? undefined, deploymentDays: sprint.deploymentDays ?? undefined },
      timezone: process.env.APP_TIMEZONE || settings?.timezone || "Asia/Kolkata", autoPauseHours: settings?.autoPauseHours ?? 10, exportedAt,
      people: people.map(person => ({ id: String(person._id), name: person.name, username: person.username })),
      items: items.map(item => ({ id: String(item._id), parentId: item.parentId ? String(item.parentId) : null, title: item.title, description: item.description ?? "", status: item.status, priority: item.priority ?? "medium", assigneeId: item.assigneeId ? String(item.assigneeId) : null, estimateHours: item.estimateHours ?? 0, isProposed: item.isProposed ?? false, plannedStartDate: item.plannedStartDate, plannedFinishDate: item.plannedFinishDate, completedAt: item.completedAt, branch: item.branch })),
      logs: logs.map(log => ({ id: String(log._id), itemId: String(log.workItemId), userId: String(log.userId), kind: log.kind, source: log.source, approvalStatus: log.approvalStatus, workDate: log.workDate, startedAt: log.startedAt, endedAt: log.endedAt ?? null, durationMin: log.durationMin ?? 0, reason: log.reason, pauseReason: log.pauseReason, submissionNumber: log.submissionNumber, autoPaused: log.autoPaused, needsReview: log.needsReview, confirmedAt: log.confirmedAt, confirmationRequestedAt: log.confirmationRequestedAt })),
      submissions: submissions.map(submission => ({ id: String(submission._id), itemId: String(submission.workItemId), number: submission.number, developerId: String(submission.developerId), submittedAt: submission.submittedAt, devHoursSinceLast: submission.devHoursSinceLast ?? 0, qaRequired: submission.qaRequired ?? true, qa: { userId: submission.qa?.userId ? String(submission.qa.userId) : null, result: submission.qa?.result ?? "pending", at: submission.qa?.at, reason: submission.qa?.reason, qaHours: submission.qa?.qaHours ?? 0 }, note: submission.note, fixDescription: submission.fixDescription, commits: submission.commits.map((commit: { url?: string | null; description?: string | null }) => ({ url: commit.url, description: commit.description })) })),
      events: events.map(event => ({ itemId: event.entityId ?? "", actorId: String(event.actorId), action: event.action, at: event.at, fromStatus: status(event.before), toStatus: status(event.after) })),
    };
  }, { readConcern: { level: "snapshot" }, readPreference: "primary" });
}
