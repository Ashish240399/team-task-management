import "server-only";
import { STATUS_LABEL } from "@/lib/domain/workflow";
import { fileUpdatesSchema } from "@/lib/assistant/status-file";
import { createHash } from "node:crypto";
import { z } from "zod";
import { formatInTimeZone } from "date-fns-tz";
import { UserError, type CurrentUser } from "@/server/auth";
import { connectDb } from "@/server/db";
import { Project, User, WorkItem, Sprint, Issue, Comment, Dependency, TimeLog, TimeCorrection, Submission, Leave, Notification, Settings } from "@/server/models";
import { projectEditSchema, itemSchema, userUpdateSchema, settingsSchema, sprintSchema } from "@/lib/validation";
import { proposalImpact, type ProposalPlan } from "@/lib/domain/proposals";
import { developmentRangeError, isCalendarDate, rollupSchedule, shiftDevelopmentRange, sprintPhases, type SprintAllocation } from "@/lib/domain/sprints";
import { validateItemSchedule, validateSprintDraft } from "@/server/sprints";
import { getSettings } from "@/server/work";
import { AssistantError } from "./policy";
import { referenceField } from "./operation-input";

const recordId = z.string().regex(/^[a-f\d]{24}$/i, "Choose an existing record");
const kinds = ["projects", "users", "items", "sprints", "issues", "comments", "dependencies", "timeLogs", "timeCorrections", "submissions", "leaves", "notifications"] as const;
export const referenceSchema = z.object({ kind: z.enum(kinds), query: z.string().trim().min(1).max(200), projectId: recordId.optional() }).strict();
type Kind = typeof kinds[number];
type Row = Record<string, unknown>;
type ReadModel = {
  find(filter: Row, projection: Record<string, 1>): { limit(n: number): { sort(order: Record<string, 1>): { lean(): Promise<Row[]> } } };
  findOne(filter: Row, projection: Record<string, 1>): { lean(): Promise<Row | null> };
};
const meta = ["_id", "updatedAt", "__v"];
const columns: Record<Kind, readonly string[]> = {
  projects: ["name", "code", "description", "priority", "status", "startDate", "deadline", "memberIds", "archived", "baselineVersion", "planningVersion"],
  users: ["name", "username", "email", "phone", "roles", "isActive", "capacityHoursPerDay", "workDays", "failedLogins", "lockedUntil"],
  items: ["projectId", "parentId", "sprintId", "title", "description", "priority", "assigneeId", "estimateHours", "qaRequired", "status", "branch", "qaCycles", "qaUserId", "submissionCount", "plannedStartDate", "plannedFinishDate", "isProposed", "blockedByItemIds", "origin", "requestedBy", "requestedAt", "originalPlan", "proposalRequest", "dateChangeRequest"],
  sprints: ["projectId", "name", "startDate", "workingDates", "durationDays", "developmentDays", "qaDays", "deploymentDays"],
  issues: ["projectId", "workItemId", "number", "title", "description", "severity", "status"],
  comments: ["workItemId", "authorId", "body", "editedAt", "createdAt"],
  dependencies: ["projectId", "workItemId", "requesterId", "providerId", "externalProviderName", "providerItemId", "description", "status", "neededBy", "keepWorking"],
  timeLogs: ["projectId", "workItemId", "userId", "kind", "source", "startedAt", "endedAt", "workDate", "durationMin", "approvalStatus", "needsReview", "reason"],
  timeCorrections: ["timeLogId", "workItemId", "requesterId", "reason", "status", "originalStart", "originalEnd", "requestedStart", "requestedEnd", "decidedAt", "decisionNote"],
  submissions: ["projectId", "workItemId", "developerId", "number", "commits", "submittedAt", "qaRequired", "qa"],
  leaves: ["userId", "from", "to", "note"], notifications: ["userId", "type", "text", "isRead", "createdAt"],
};
const textColumns: Record<Kind, readonly string[]> = {
  projects: ["name", "code"], users: ["name", "username"], items: ["title"], sprints: ["name"], issues: ["title", "description"], comments: ["body"],
  dependencies: ["description", "externalProviderName"], timeLogs: ["reason", "workDate"], timeCorrections: ["reason"], submissions: ["commits.url"], leaves: ["note", "from", "to"], notifications: ["text"],
};
const settingsColumns = [...meta, ...Object.keys(settingsSchema.shape), "timezone"];
function model(kind: Kind): ReadModel {
  switch (kind) {
    case "projects": return Project as unknown as ReadModel;
    case "users": return User as unknown as ReadModel;
    case "items": return WorkItem as unknown as ReadModel;
    case "sprints": return Sprint as unknown as ReadModel;
    case "issues": return Issue as unknown as ReadModel;
    case "comments": return Comment as unknown as ReadModel;
    case "dependencies": return Dependency as unknown as ReadModel;
    case "timeLogs": return TimeLog as unknown as ReadModel;
    case "timeCorrections": return TimeCorrection as unknown as ReadModel;
    case "submissions": return Submission as unknown as ReadModel;
    case "leaves": return Leave as unknown as ReadModel;
    case "notifications": return Notification as unknown as ReadModel;
  }
}
function assertAdmin(user: CurrentUser) {
  if (!user.isAdmin) throw new AssistantError("Only an admin can resolve Admin action records.", 403);
}
const validId = (value: unknown): value is string => typeof value === "string" && recordId.safeParse(value).success;
const projection = (keys: readonly string[]) => Object.fromEntries(keys.map(key => [key, 1 as const]));
function plain(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value === "object" && "toHexString" in value && typeof value.toHexString === "function") return value.toHexString();
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, v]) => [key, plain(v)]));
  return value;
}
function pick(row: Row, keys: readonly string[]): Row {
  return Object.fromEntries(keys.filter(key => row[key] !== undefined).map(key => [key, plain(row[key])]));
}
function editable(row: Row, shape: Record<string, z.ZodType>): Row {
  return Object.fromEntries(Object.entries(shape).filter(([key, schema]) => row[key] !== undefined &&
    // Omit legacy null optional metadata: the update action then preserves its stored value.
    !(row[key] === null && schema.safeParse(undefined).success && !schema.safeParse(null).success))
    .map(([key]) => [key, plain(row[key])]));
}
function safeRow(kind: Kind, row: Row): Row {
  const result = pick(row, [...meta, ...columns[kind]]);
  if (Array.isArray(result.commits)) result.commits = result.commits.map(commit => pick(commit as Row, ["url", "provider", "repo", "commitId", "description"]));
  if (result.qa && typeof result.qa === "object") result.qa = pick(result.qa as Row, ["userId", "result", "at", "qaHours"]);
  if (result.originalPlan && typeof result.originalPlan === "object") result.originalPlan = pick(result.originalPlan as Row, ["estimateHours", "plannedStartDate", "plannedFinishDate"]);
  if (result.proposalRequest && typeof result.proposalRequest === "object") result.proposalRequest = pick(result.proposalRequest as Row, ["title", "description", "estimateHours", "plannedStartDate", "plannedFinishDate", "reason"]);
  return result;
}
function label(kind: Kind, row: Row): string {
  const value = row.name ?? row.title ?? row.body ?? row.description ?? row.text ?? row.reason ?? row.note;
  return typeof value === "string" && value.trim() ? value.slice(0, 180) : `${kind} ${row.number ?? row.workDate ?? row.from ?? row._id}`;
}
async function load(kind: Kind, id: string, user: CurrentUser): Promise<Row> {
  const row = await model(kind).findOne({ _id: id, ...(kind === "notifications" ? { userId: user.id } : {}) }, projection([...meta, ...columns[kind]])).lean();
  if (!row) throw new AssistantError(`The selected ${kind} record no longer exists or is unavailable.`, 404);
  return safeRow(kind, row);
}
async function settings() {
  const row = await (Settings as unknown as ReadModel).findOne({ key: "global" }, projection(settingsColumns)).lean();
  return row ? pick(row, settingsColumns) : null;
}

/** The argument schema and fixed switch are the complete query surface exposed to the model. */
export async function resolveAdminReference(user: CurrentUser, input: z.input<typeof referenceSchema>): Promise<Row[]> {
  assertAdmin(user);
  const { kind, query, projectId } = referenceSchema.parse(input);
  await connectDb();
  const literal = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  let filter: Row = validId(query) ? { _id: query } : { $or: textColumns[kind].map(key => ({ [key]: literal })) };
  if (kind === "issues" && /^\d+$/.test(query) && Number.isSafeInteger(Number(query)) && !validId(query)) {
    (filter.$or as Row[]).push({ number: Number(query) });
  }
  if (kind === "notifications") filter.userId = user.id;
  if (projectId) {
    if (kind === "projects") filter = { $and: [filter, { _id: projectId }] };
    else if (["items", "sprints", "issues", "dependencies", "timeLogs", "submissions"].includes(kind)) filter.projectId = projectId;
    else if (kind === "comments" || kind === "timeCorrections") {
      const items = await model("items").find({ projectId }, { _id: 1 }).limit(200).sort({ _id: 1 }).lean();
      filter.workItemId = { $in: items.map(row => row._id) };
    } else if (kind === "users" || kind === "leaves") {
      const project = await load("projects", projectId, user);
      const members = Array.isArray(project.memberIds) ? project.memberIds : [];
      if (kind === "users") filter = { $and: [filter, { _id: { $in: members } }] };
      else filter.userId = { $in: [...members, null] };
    } else throw new AssistantError("Project scoping is unavailable for this record type.");
  }
  const rows = await model(kind).find(filter, projection([...meta, ...columns[kind]])).limit(20).sort({ _id: 1 }).lean();
  return rows.slice(0, 20).map(row => {
    const safe = safeRow(kind, row);
    const { _id, updatedAt: _updatedAt, __v: _version, ...fields } = safe;
    void _updatedAt; void _version;
    return { id: String(_id), label: label(kind, safe), ...fields };
  });
}

function references(fields: Row, depth = 0): [Kind, string][] {
  if (depth > 8) throw new AssistantError("This action has too many nested fields.");
  const found: [Kind, string][] = [];
  for (const [key, value] of Object.entries(fields)) {
    const kind = referenceField(key)?.kind;
    if (kind) for (const entry of Array.isArray(value) ? value : [value]) if (validId(entry)) found.push([kind, entry]);
    if (Array.isArray(value)) {
      for (const entry of value) if (entry && typeof entry === "object") found.push(...references(entry as Row, depth + 1));
    } else if (value && typeof value === "object") found.push(...references(value as Row, depth + 1));
  }
  return found;
}
const timerOperations = new Set(["startTimerAction", "startQaAction", "pauseTimerAction", "markPartialAction", "completeAction", "finishTestingAction", "getRunningTimerAction"]);
async function running(user: CurrentUser): Promise<Row[]> {
  // runningTimers/getRunningLogs can auto-pause and write; previews must only read.
  const rows = await model("timeLogs").find({ userId: user.id, endedAt: null, source: "timer" }, projection([...meta, ...columns.timeLogs])).limit(201).sort({ _id: 1 }).lean();
  if (rows.length > 200) throw new AssistantError("Too many running timers to review in one command. Pause tasks from My work first.");
  return rows.map(row => safeRow("timeLogs", row));
}
const object = (value: unknown): Row | undefined => value && typeof value === "object" && !Array.isArray(value) ? value as Row : undefined;
const developmentDates = ["plannedStartDate", "plannedFinishDate"] as const;
function plan(row: Row): ProposalPlan {
  return { estimateHours: Number(row.estimateHours ?? 0), plannedStartDate: typeof row.plannedStartDate === "string" ? row.plannedStartDate : null, plannedFinishDate: typeof row.plannedFinishDate === "string" ? row.plannedFinishDate : null };
}
async function approvedChildren(parentId: string): Promise<Row[]> {
  const rows = await model("items").find({ parentId, isProposed: false }, projection([...meta, ...columns.items])).limit(201).sort({ _id: 1 }).lean();
  if (rows.length > 200) throw new AssistantError("This proposal has too many approved siblings to review in one command.");
  return rows.map(row => safeRow("items", row));
}
async function proposalReview(user: CurrentUser, item: Row, fields: Row) {
  const estimate = itemSchema.shape.estimateHours.safeParse(fields.estimateHours);
  const range = object(fields.range);
  if (!validId(item.parentId) || !estimate.success || !range ||
    typeof range.plannedStartDate !== "string" || !isCalendarDate(range.plannedStartDate) ||
    typeof range.plannedFinishDate !== "string" || !isCalendarDate(range.plannedFinishDate) || range.plannedFinishDate < range.plannedStartDate) return null;
  const parent = await load("items", item.parentId, user);
  const children = (await approvedChildren(item.parentId)).map(plan);
  const candidate = { estimateHours: estimate.data, plannedStartDate: range.plannedStartDate, plannedFinishDate: range.plannedFinishDate };
  return { impact: proposalImpact(plan(parent), children, candidate), currentPlan: children.length ? rollupSchedule(children) : plan(parent) };
}
async function sprintReview(operation: string, fields: Row) {
  if (operation !== "saveSprintAction" || !validId(fields.projectId) || fields.sprintId !== undefined && !validId(fields.sprintId)) return null;
  const input = sprintSchema.safeParse(pick(fields, ["name", "startDate", "rescheduleWork", "durationDays", "developmentDays", "qaDays", "deploymentDays"]));
  if (!input.success) return null;
  try {
    // This service reads only; it is also the save action's authoritative calendar/shift validator.
    const draft = await validateSprintDraft(fields.projectId, input.data, fields.sprintId as string | undefined);
    if (draft.scheduleUpdates.length > 200) throw new AssistantError("This sprint shifts too many work items to review in one command.");
    return { draft, error: null };
  } catch (error) {
    if (!(error instanceof UserError)) throw error;
    return { draft: null, error: error.message };
  }
}
const calendarDateKeys = new Set(["startDate", "plannedStartDate", "plannedFinishDate", "date", "from", "to", "workingDates"]);
function calendarDates(row: Row, depth = 0): string[] {
  if (depth > 8) return [];
  const dates: string[] = [];
  for (const [key, value] of Object.entries(row)) {
    if (calendarDateKeys.has(key)) for (const entry of Array.isArray(value) ? value : [value]) if (typeof entry === "string" && isCalendarDate(entry)) dates.push(entry);
    if (Array.isArray(value)) {
      for (const entry of value) if (object(entry)) dates.push(...calendarDates(entry as Row, depth + 1));
    } else if (object(value)) dates.push(...calendarDates(value as Row, depth + 1));
  }
  return dates;
}
async function calendarSnapshot(dates: string[], userIds: string[]) {
  if (!dates.length) return [];
  const ordered = [...dates].sort();
  const rows = await model("leaves").find({
    $or: [{ userId: null }, ...(userIds.length ? [{ userId: { $in: userIds.sort() } }] : [])],
    from: { $lte: ordered[ordered.length - 1] }, to: { $gte: ordered[0] },
  }, projection([...meta, ...columns.leaves])).limit(201).sort({ _id: 1 }).lean();
  if (rows.length > 200) throw new AssistantError("This action affects too many calendar records to review in one command.");
  return rows.map(row => safeRow("leaves", row)).sort((a, b) => String(a._id).localeCompare(String(b._id)));
}
export function createOperationContext(user: CurrentUser) {
  assertAdmin(user);
  return {
    async hydrate(operation: string, fields: Row): Promise<Row> {
      assertAdmin(user);
      if (operation === "saveSprintAction" && validId(fields.sprintId)) {
        await connectDb();
        const sprint = await load("sprints", fields.sprintId, user);
        return { ...pick(sprint, ["projectId", "name", "startDate", "durationDays", "developmentDays", "qaDays", "deploymentDays"]), ...fields };
      }
      if (["adminEditLogAction", "requestCorrectionAction"].includes(operation) && validId(fields.logId)) {
        await connectDb();
        const log = await load("timeLogs", fields.logId, user);
        const current: Row = {};
        // Match the existing time-entry UI: these controls use IST, including the date.
        if (typeof log.startedAt === "string") {
          current.date = formatInTimeZone(log.startedAt, "Asia/Kolkata", "yyyy-MM-dd");
          current.start = formatInTimeZone(log.startedAt, "Asia/Kolkata", "HH:mm");
        }
        if (typeof log.endedAt === "string") current.end = formatInTimeZone(log.endedAt, "Asia/Kolkata", "HH:mm");
        return { ...current, ...fields };
      }
      if (operation === "changeOwnCredentialsAction") {
        await connectDb();
        return { ...pick(await load("users", user.id, user), ["username"]), ...fields };
      }
      if (operation === "convertDependencyAction" && validId(fields.dependencyId)) {
        await connectDb();
        const dependency = await load("dependencies", fields.dependencyId, user);
        return { ...(typeof dependency.description === "string" ? { title: dependency.description.slice(0, 80) } : {}), ...fields };
      }
      if (operation === "fixCommitLinkAction" && validId(fields.submissionId)) {
        await connectDb();
        const submission = await load("submissions", fields.submissionId, user);
        return { ...(Array.isArray(submission.commits) && submission.commits.length === 1 ? { commitIndex: 0 } : {}), ...fields };
      }
      if (operation === "approveProposalAction" && validId(fields.itemId)) {
        await connectDb();
        const item = await load("items", fields.itemId, user);
        const hydrated: Row = { estimateHours: item.estimateHours, ...fields };
        if (fields.approve !== true) return hydrated;
        const currentRange = pick(item, developmentDates.filter(key => typeof item[key] === "string"));
        if (fields.range === undefined || object(fields.range)) hydrated.range = { ...currentRange, ...object(fields.range) };
        const decision = object(fields.decision);
        const trustedDecision: Row = decision ? { ...decision } : {};
        delete trustedDecision.impactKey;
        if (decision) hydrated.decision = trustedDecision;
        const review = await proposalReview(user, item, hydrated);
        if (review && (fields.decision === undefined || decision)) {
          // An earlier explicit acceptance only covers the impact that the Admin reviewed.
          if (decision?.impactKey !== undefined && decision.impactKey !== review.impact.key && trustedDecision.scopeConfirmed === true) trustedDecision.scopeConfirmed = false;
          hydrated.decision = { ...trustedDecision, impactKey: review.impact.key };
        }
        return hydrated;
      }
      const target = operation === "updateProjectAction" ? ["projects", "projectId", projectEditSchema.shape] as const
        : operation === "updateItemAction" ? ["items", "itemId", itemSchema.shape] as const
        : operation === "updateUserAction" ? ["users", "userId", userUpdateSchema.shape] as const : undefined;
      if (target && validId(fields[target[1]])) {
        await connectDb();
        const record = await load(target[0], fields[target[1]] as string, user);
        const hydrated = { ...editable(record, target[2]), ...fields };
        if (operation === "updateProjectAction" && (Array.isArray(fields.addMemberIds) || Array.isArray(fields.removeMemberIds))) {
          if (["addMemberIds", "removeMemberIds"].some(key => fields[key] !== undefined && !z.array(recordId).safeParse(fields[key]).success)) {
            delete hydrated.memberIds;
            return hydrated;
          }
          const members = Array.isArray(record.memberIds) ? record.memberIds.map(String) : [];
          const additions = Array.isArray(fields.addMemberIds) ? fields.addMemberIds.filter(validId) : [];
          const removals = Array.isArray(fields.removeMemberIds) ? fields.removeMemberIds.filter(validId) : [];
          hydrated.memberIds = [...new Set([...members.filter(id => !removals.includes(id)), ...additions])];
          delete hydrated.addMemberIds;
          delete hydrated.removeMemberIds;
        }
        return hydrated;
      }
      if (operation === "updateSettingsAction") {
        await connectDb();
        return { ...pick(await getSettings(), Object.keys(settingsSchema.shape)), ...fields };
      }
      return { ...fields };
    },
    async inspect(operation: string, fields: Row) {
      assertAdmin(user);
      await connectDb();
      const sprint = await sprintReview(operation, fields);
      const refs = references(fields);
      if (operation === "changeOwnCredentialsAction") refs.push(["users", user.id]);
      for (const update of sprint?.draft?.scheduleUpdates ?? []) if (validId(update.id)) refs.push(["items", update.id]);
      if (operation === "approveProposalAction" && validId(fields.itemId)) {
        const item = await load("items", fields.itemId, user);
        if (validId(item.parentId)) {
          for (const child of await approvedChildren(item.parentId)) if (validId(child._id)) refs.push(["items", child._id]);
        }
      }
      if (refs.length > 200) throw new AssistantError("This action references too many records. Split it into smaller steps.");
      const pending = new Map(refs.map(([kind, id]) => [`${kind}:${id}`, [kind, id] as const]));
      const visited = new Map<string, Row>();
      const labels: Record<string, string> = {};
      // Include owning projects/items and scheduling/membership records, even when the draft only names an item.
      while (pending.size) {
        const batch = [...pending.entries()];
        pending.clear();
        // Confirmation shares a MongoDB session; its transaction cannot run parallel queries.
        for (const [key, [kind, id]] of batch) {
          const row = await load(kind, id, user);
          visited.set(key, row);
          labels[id] = label(kind, row);
        }
        for (const [, [kind, id]] of batch) {
          for (const [relatedKind, relatedId] of references(visited.get(`${kind}:${id}`)!)) {
            const key = `${relatedKind}:${relatedId}`;
            if (!visited.has(key)) pending.set(key, [relatedKind, relatedId]);
          }
        }
        if (visited.size + pending.size > 200) throw new AssistantError("This action affects too many related records. Split it into smaller steps.");
      }
      const records = [...visited.entries()].sort(([a], [b]) => a.localeCompare(b));
      const dates = [...calendarDates(fields), ...calendarDates(sprint?.draft ?? {}), ...records.filter(([key]) => key.startsWith("items:") || key.startsWith("sprints:")).flatMap(([, row]) => calendarDates(row))];
      const calendar = await calendarSnapshot(dates, records.filter(([key]) => key.startsWith("users:")).map(([, row]) => String(row._id)));
      const state = { operation, records, calendar, settings: await settings(), sprintDraft: sprint?.draft ?? null, sprintError: sprint?.error ?? null, ...(timerOperations.has(operation) ? { runningTimers: await running(user) } : {}) };
      const details: { label: string; value: string }[] = [];
      if (["deleteProjectAction", "deleteSprintAction", "deleteItemAction"].includes(operation)) details.push({ label: "Permanent deletion", value: "Deletes this target and its contained work, including time logs, submissions, issues and comments. This cannot be undone." });
      const displayValues: Record<string, string> = {};
      if (operation === "applyTaskStatuses") {
        const batch = fileUpdatesSchema.safeParse(fields);
        if (batch.success) displayValues.updates = batch.data.updates.map(row =>
          `${row.title}: ${STATUS_LABEL[row.from]} → ${STATUS_LABEL[row.to]}\n${row.evidence}`
        ).join("\n\n");
      }
      if (operation === "fixCommitLinkAction" && validId(fields.submissionId) && typeof fields.commitIndex === "number") {
        const submission = visited.get(`submissions:${fields.submissionId}`);
        const commit = Array.isArray(submission?.commits) ? object(submission.commits[fields.commitIndex]) : undefined;
        if (typeof commit?.url === "string") displayValues.commitIndex = commit.url;
      }
      if (operation === "updateProjectAction" && validId(fields.projectId) && Array.isArray(fields.memberIds)) {
        const current = visited.get(`projects:${fields.projectId}`);
        const previous = Array.isArray(current?.memberIds) ? current.memberIds.map(String) : [];
        const next = fields.memberIds.map(String);
        const changes = [
          ["Members added", next.filter(id => !previous.includes(id))],
          ["Members removed", previous.filter(id => !next.includes(id))],
          ["Members kept", next.filter(id => previous.includes(id))],
        ] as const;
        for (const [label, ids] of changes) if (ids.length) details.push({ label, value: ids.map(id => labels[id] ?? id).join(", ") });
      }
      if (sprint?.draft) {
        const { workingDates, scheduleUpdates } = sprint.draft;
        const phases = sprintPhases(workingDates, sprint.draft);
        details.push(
          { label: "Working dates", value: workingDates.join(", ") },
          ...(phases.devStart ? [{ label: "Development", value: `${phases.devStart} through ${phases.devEnd}` }] : []),
          ...(phases.qaStart ? [{ label: "QA", value: `${phases.qaStart} through ${phases.qaEnd}` }] : []),
          ...(phases.deployDate ? [{ label: "Deployment", value: phases.deployDate === phases.endDate ? phases.deployDate : `${phases.deployDate} through ${phases.endDate}` }] : []),
          { label: "Sprint end", value: phases.endDate },
          { label: "Work rescheduling", value: scheduleUpdates.length ? `${scheduleUpdates.length} existing work item${scheduleUpdates.length === 1 ? "" : "s"} will shift` : "No existing work item dates change" },
        );
        for (const update of scheduleUpdates) {
          const current = visited.get(`items:${update.id}`);
          details.push({ label: `Shift: ${labels[update.id] ?? update.id}`, value: `${current?.plannedStartDate ?? "unplanned"} through ${current?.plannedFinishDate ?? "unplanned"} → ${update.plannedStartDate} through ${update.plannedFinishDate}` });
        }
      } else if (sprint?.error) details.push({ label: "Sprint validation", value: sprint.error });
      return { fingerprint: createHash("sha256").update(JSON.stringify(plain(state))).digest("hex"), labels, details, displayValues };
    },
    async requirements(operation: string, fields: Row): Promise<{ field: string; message: string }[]> {
      assertAdmin(user);
      if (operation === "createProjectAction" && typeof fields.code === "string") {
        await connectDb();
        const code = fields.code.trim().toUpperCase();
        const existing = await model("projects").findOne({ code }, { code: 1 }).lean();
        return existing && String(existing.code).toUpperCase() === code ? [{ field: "code", message: `The code ${code} is already used. Choose a different project code.` }] : [];
      }
      if (operation === "changeProjectDateAction" && validId(fields.projectId) && typeof fields.to === "string" && isCalendarDate(fields.to)) {
        await connectDb();
        const project = await load("projects", fields.projectId, user);
        const start = fields.field === "startDate" ? fields.to : String(project.startDate ?? "").slice(0, 10);
        const deadline = fields.field === "deadline" ? fields.to : String(project.deadline ?? "").slice(0, 10);
        if (start && deadline && deadline < start) return [{ field: "to", message: "The deadline must be on or after the start date." }];
      }
      if (operation === "createItemAction" || operation === "updateItemAction") {
        await connectDb();
        const item = operation === "updateItemAction" && validId(fields.itemId) ? await load("items", fields.itemId, user) : undefined;
        const parentId = item?.parentId ?? fields.parentId;
        const parent = validId(parentId) ? await load("items", parentId, user) : undefined;
        const projectId = item?.projectId ?? fields.projectId ?? parent?.projectId;
        if (!validId(projectId)) return [];
        const project = await load("projects", projectId, user);
        const missing: { field: string; message: string }[] = [];
        if (validId(fields.assigneeId)) {
          const person = await load("users", fields.assigneeId, user);
          if (!Array.isArray(project.memberIds) || !project.memberIds.map(String).includes(fields.assigneeId)) missing.push({ field: "assigneeId", message: `${label("users", person)}: add this person to the project first, or choose an existing project member.` });
          else if (person.isActive === false) missing.push({ field: "assigneeId", message: "Choose an active project member." });
        }
        const start = String(project.startDate ?? "").slice(0, 10);
        const deadline = String(project.deadline ?? "").slice(0, 10);
        for (const key of developmentDates) if (typeof fields[key] === "string" && isCalendarDate(fields[key]) && (start && fields[key] < start || deadline && fields[key] > deadline)) {
          missing.push({ field: key, message: `Development dates must fit within the project dates ${start} through ${deadline}.` });
        }
        const sprintId = fields.sprintId ?? parent?.sprintId;
        if (!validId(sprintId)) {
          const choices = await model("sprints").find({ projectId }, projection(["name", "projectId"])).limit(20).sort({ _id: 1 }).lean();
          missing.push({ field: "sprintId", message: choices.length ? `Choose a sprint from ${label("projects", project)}: ${choices.map(row => label("sprints", row)).join(", ")}.` : `${label("projects", project)} has no sprints yet. Offer to create Sprint 1 with a working start date; the end date is calculated from ten shared working days.` });
        }
        const input = itemSchema.safeParse(fields);
        // Reuse the action's read-only sprint and capacity boundary once required inputs are present.
        // Parent tasks with approved children are scheduled by their children's rollup during edits.
        const children = item && !item.parentId ? await approvedChildren(String(item._id)) : [];
        if (!missing.length && input.success && item && children.length && validId(sprintId) && sprintId !== item.sprintId) {
          if (fields.rescheduleSubtasks !== true) missing.push({ field: "rescheduleSubtasks", message: "Confirm shifting the subtask development dates when moving this task to another sprint." });
          else if (validId(item.sprintId)) {
            const from = await load("sprints", item.sprintId, user);
            const to = await load("sprints", sprintId, user);
            if (to.projectId !== projectId) missing.push({ field: "sprintId", message: "Choose a sprint from this project." });
            else for (const child of children) {
              try {
                const source = { plannedStartDate: typeof child.plannedStartDate === "string" ? child.plannedStartDate : null, plannedFinishDate: typeof child.plannedFinishDate === "string" ? child.plannedFinishDate : null };
                const rangeError = developmentRangeError(from.workingDates as string[], source, from as Partial<SprintAllocation>);
                if (rangeError) throw new UserError(rangeError);
                let range: ReturnType<typeof shiftDevelopmentRange>;
                try { range = shiftDevelopmentRange(from.workingDates as string[], to.workingDates as string[], source, from as Partial<SprintAllocation>, to as Partial<SprintAllocation>); }
                catch (error) { throw new UserError((error as Error).message); }
                await validateItemSchedule(projectId, { ...range, sprintId, estimateHours: Number(child.estimateHours), assigneeId: String(child.assigneeId) });
              } catch (error) {
                if (!(error instanceof UserError)) throw error;
                missing.push({ field: "sprintId", message: `Cannot move “${child.title}”: ${error.message}` });
              }
            }
          }
        }
        if (!missing.length && input.success && !children.length) {
          try { await validateItemSchedule(projectId, input.data, parent ? { projectId: parent.projectId, sprintId: parent.sprintId } : null); }
          catch (error) {
            if (!(error instanceof UserError)) throw error;
            missing.push({ field: "plannedFinishDate", message: error.message });
          }
        }
        return missing;
      }
      if (operation === "saveSprintAction") {
        await connectDb();
        const sprint = await sprintReview(operation, fields);
        return sprint?.error ? [{ field: sprint.error.includes("with this name already exists") ? "name" : sprint.error.includes("Shift existing development schedules") ? "rescheduleWork" : "startDate", message: sprint.error }] : [];
      }
      if (operation === "approveProposalAction" && fields.approve === true && validId(fields.itemId)) {
        await connectDb();
        const review = await proposalReview(user, await load("items", fields.itemId, user), fields);
        if (!review?.impact.requiresScopeApproval) return [];
        const { impact, currentPlan } = review;
        const explanation = `Scope changes from ${impact.currentHours} h to ${impact.resultingHours} h. Current development dates: ${currentPlan.plannedStartDate ?? "unplanned"} through ${currentPlan.plannedFinishDate ?? "unplanned"}; resulting dates: ${impact.plannedStartDate ?? "unplanned"} through ${impact.plannedFinishDate ?? "unplanned"}.`;
        const decision = object(fields.decision);
        const missing: { field: string; message: string }[] = [];
        if (decision?.scopeConfirmed !== true) missing.push({ field: "decision.scopeConfirmed", message: `${explanation} Explicitly confirm accepting this scope increase.` });
        if (typeof decision?.scopeReason !== "string" || !decision.scopeReason.trim()) missing.push({ field: "decision.scopeReason", message: `${explanation} Give the reason for accepting this scope increase.` });
        return missing;
      }
      if (!["startTimerAction", "startQaAction", "completeAction"].includes(operation) || !validId(fields.itemId)) return [];
      await connectDb();
      const item = await load("items", fields.itemId, user);
      const missing: { field: string; message: string }[] = [];
      const supplied = (key: string) => typeof fields[key] === "string" && !!fields[key].trim();
      if ((operation === "completeAction" || operation === "startTimerAction" && item.status !== "in_qa") && !item.branch && !supplied("branch")) missing.push({ field: "branch", message: "Enter the branch you're working on" });
      if (operation === "completeAction" && Number(item.submissionCount) >= 1 && !supplied("fixDescription")) missing.push({ field: "fixDescription", message: "Describe what was failing and how you fixed it" });
      return missing;
    },
  };
}
