import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";
import { STATUSES } from "@/lib/domain/workflow";
import { DEP_STATUSES } from "@/lib/domain/dependencies";
import { ORIGINS } from "@/lib/domain/origin";
import { sprintPhases } from "@/lib/domain/sprints";

const { ObjectId } = Schema.Types;
const PRIORITIES = ["low", "medium", "high", "critical"] as const;

function model<T>(name: string, schema: Schema<T>): Model<T> {
  return (mongoose.models[name] as Model<T>) ?? mongoose.model<T>(name, schema);
}

// ── users ──────────────────────────────────────────────
const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    email: String,
    phone: String,
    passwordHash: { type: String, required: true },
    passwordEnc: { type: String, required: true },
    roles: { type: [String], enum: ["admin", "member", "qa", "product_manager"], default: ["member"] },
    isActive: { type: Boolean, default: true },
    capacityHoursPerDay: { type: Number, default: 8 },
    workDays: { type: [Number], default: [1, 2, 3, 4, 5] },
    failedLogins: { type: Number, default: 0 },
    lockedUntil: { type: Date, default: null },
  },
  { timestamps: true },
);
export const User = model("User", userSchema);
export type UserDoc = InferSchemaType<typeof userSchema> & { _id: mongoose.Types.ObjectId };

// ── sessions ───────────────────────────────────────────
const sessionSchema = new Schema(
  {
    userId: { type: ObjectId, ref: "User", required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    authVersion: { type: Number, default: 1 },
    userAgent: String,
    expiresAt: { type: Date, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const Session = model("Session", sessionSchema);

// ── projects ───────────────────────────────────────────
const projectSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    description: { type: String, default: "" },
    startDate: { type: Date, required: true },
    deadline: { type: Date, required: true },
    dateHistory: [
      {
        field: { type: String, enum: ["startDate", "deadline"] },
        from: Date,
        to: Date,
        reason: String,
        by: { type: ObjectId, ref: "User" },
        at: Date,
      },
    ],
    status: { type: String, enum: ["planning", "active", "on_hold", "completed", "cancelled"], default: "planning" },
    priority: { type: String, enum: PRIORITIES, default: "medium" },
    memberIds: [{ type: ObjectId, ref: "User" }],
    archived: { type: Boolean, default: false },
    baselineVersion: { type: Number, default: 0 },
    planningVersion: { type: Number, default: 0 },
    requestedBy: { type: String, default: null },
    requestedAt: { type: Date, default: null },
    health: { type: String, enum: ["on_track", "at_risk", "will_miss", null], default: null },
    projectedFinish: { type: String, default: null },
    deadlineNotified: { type: Boolean, default: false },
  },
  { timestamps: true },
);
export const Project = model("Project", projectSchema);
export type ProjectDoc = InferSchemaType<typeof projectSchema> & { _id: mongoose.Types.ObjectId };

// The calendar is a snapshot: changing settings or holidays never moves a committed sprint.
const sprintSchema = new Schema({
  projectId: { type: ObjectId, ref: "Project", required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  startDate: { type: String, required: true },
  durationDays: { type: Number, default: 10 },
  developmentDays: Number,
  qaDays: Number,
  deploymentDays: Number,
  workingDates: { type: [String], required: true, validate: { validator: function (dates: string[]): boolean {
    const read = (key: string) => this.get(key) as number | undefined;
    try {
      if (dates.length !== (read("durationDays") ?? 10) || dates[0] !== this.get("startDate")) return false;
      sprintPhases(dates, { developmentDays: read("developmentDays"), qaDays: read("qaDays"), deploymentDays: read("deploymentDays") });
      return true;
    } catch { return false; }
  }, message: "Sprint working dates must match its duration, start and team allocations." } },
}, { timestamps: true });
sprintSchema.index({ projectId: 1, startDate: 1 }, { unique: true });
sprintSchema.index({ projectId: 1, name: 1 }, { unique: true, collation: { locale: "en", strength: 2 } });
export const Sprint = model("Sprint", sprintSchema);

// ── work items (tasks & subtasks) ──────────────────────
const workItemSchema = new Schema(
  {
    projectId: { type: ObjectId, ref: "Project", required: true, index: true },
    sprintId: { type: ObjectId, ref: "Sprint", required: true, index: true },
    plannedStartDate: { type: String, default: null },
    plannedFinishDate: { type: String, default: null },
    dateChangeRequest: { type: new Schema({
      id: { type: String, required: true },
      requestedBy: { type: ObjectId, ref: "User", required: true },
      requestedAt: { type: Date, required: true },
      sprintId: { type: ObjectId, ref: "Sprint", required: true },
      assigneeId: { type: ObjectId, ref: "User", default: null },
      previousStartDate: { type: String, default: null },
      previousFinishDate: { type: String, default: null },
      plannedStartDate: { type: String, required: true },
      plannedFinishDate: { type: String, required: true },
    }, { _id: false }), default: null },
    parentId: { type: ObjectId, ref: "WorkItem", default: null, index: true },
    type: { type: String, enum: ["task", "subtask"], default: "task" },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    priority: { type: String, enum: PRIORITIES, default: "medium" },
    assigneeId: { type: ObjectId, ref: "User", default: null, index: true },
    estimateHours: { type: Number, default: 0 },
    status: { type: String, enum: STATUSES, default: "todo" },
    qaRequired: { type: Boolean, default: true },
    qaCycles: { type: Number, default: 0 },
    qaUserId: { type: ObjectId, ref: "User", default: null },
    submissionCount: { type: Number, default: 0 },
    /** The git branch the developer named when they started the work. */
    branch: { type: String, default: null, trim: true },
    tags: [String],
    isProposed: { type: Boolean, default: false },
    proposedBy: { type: ObjectId, ref: "User", default: null },
    proposalRequest: { type: new Schema({ title: String, description: String, estimateHours: Number, plannedStartDate: String, plannedFinishDate: String, reason: String }, { _id: false }), default: null },
    originalPlan: { type: new Schema({ estimateHours: Number, plannedStartDate: String, plannedFinishDate: String }, { _id: false }), default: null },
    proposalDecision: { type: new Schema({ by: { type: ObjectId, ref: "User" }, at: Date, scopeReason: String, before: Schema.Types.Mixed, after: Schema.Types.Mixed }, { _id: false }), default: null },
    queueOrder: { type: Number, default: 0 },
    completedAt: { type: Date, default: null },
    blockedByItemIds: [{ type: ObjectId, ref: "WorkItem" }],
    addedViaCrId: { type: ObjectId, ref: "ChangeRequest", default: null },
    fromDependencyId: { type: ObjectId, ref: "Dependency", default: null },
    estimateNotified: { type: [Number], default: [] },
    origin: { type: String, enum: [...ORIGINS, null], default: null },
    requestedBy: { type: String, default: null },
    requestedAt: { type: Date, default: null },
    projectedStart: { type: String, default: null },
    projectedFinish: { type: String, default: null },
  },
  { timestamps: true },
);
export const WorkItem = model("WorkItem", workItemSchema);
export type WorkItemDoc = InferSchemaType<typeof workItemSchema> & { _id: mongoose.Types.ObjectId };

// ── time logs ──────────────────────────────────────────
const timeLogSchema = new Schema(
  {
    workItemId: { type: ObjectId, ref: "WorkItem", required: true, index: true },
    projectId: { type: ObjectId, ref: "Project", required: true },
    userId: { type: ObjectId, ref: "User", required: true },
    kind: { type: String, enum: ["dev", "rework", "qa"], default: "dev" },
    source: { type: String, enum: ["timer", "manual"], default: "timer" },
    approvalStatus: { type: String, enum: ["approved", "pending", "rejected"], default: "approved" },
    startedAt: { type: Date, required: true },
    endedAt: { type: Date, default: null }, // null = running
    durationMin: { type: Number, default: 0 },
    workDate: { type: String, required: true },
    pauseReason: { type: String, default: null },
    confirmationRequestedAt: { type: Date, default: null },
    confirmedAt: { type: Date, default: null },
    submissionNumber: { type: Number, default: null },
    reason: String,
    autoPaused: { type: Boolean, default: false },
    needsReview: { type: Boolean, default: false },
  },
  { timestamps: true },
);
timeLogSchema.index({ userId: 1, workDate: 1 });
timeLogSchema.index({ userId: 1, endedAt: 1 });
timeLogSchema.index({ userId: 1, workItemId: 1 }, { unique: true, partialFilterExpression: { endedAt: null, source: "timer" } });
export const TimeLog = model("TimeLog", timeLogSchema);
export type TimeLogDoc = InferSchemaType<typeof timeLogSchema> & { _id: mongoose.Types.ObjectId };

// ── submissions ────────────────────────────────────────
const submissionSchema = new Schema(
  {
    workItemId: { type: ObjectId, ref: "WorkItem", required: true, index: true },
    projectId: { type: ObjectId, ref: "Project", required: true },
    number: { type: Number, required: true },
    developerId: { type: ObjectId, ref: "User", required: true },
    commits: [{ url: String, provider: String, repo: String, commitId: String, description: String }],
    fixDescription: { type: String, default: null },
    note: { type: String, default: null },
    devHoursSinceLast: { type: Number, default: 0 },
    submittedAt: { type: Date, required: true },
    qaRequired: { type: Boolean, default: true },
    qa: {
      userId: { type: ObjectId, ref: "User", default: null },
      result: { type: String, enum: ["pending", "pass", "fail", "not_required"], default: "pending" },
      reason: { type: String, default: null },
      qaHours: { type: Number, default: 0 },
      at: { type: Date, default: null },
    },
  },
  { timestamps: false },
);
submissionSchema.index({ workItemId: 1, number: 1 }, { unique: true });
export const Submission = model("Submission", submissionSchema);
export type SubmissionDoc = InferSchemaType<typeof submissionSchema> & { _id: mongoose.Types.ObjectId };

// ── dependencies ───────────────────────────────────────
const dependencySchema = new Schema(
  {
    workItemId: { type: ObjectId, ref: "WorkItem", required: true, index: true },
    projectId: { type: ObjectId, ref: "Project", required: true },
    requesterId: { type: ObjectId, ref: "User", required: true, index: true },
    providerId: { type: ObjectId, ref: "User", default: null, index: true },
    externalProviderName: { type: String, trim: true, maxlength: 120 },
    providerItemId: { type: ObjectId, ref: "WorkItem", default: null },
    description: { type: String, required: true },
    neededBy: { type: Date, default: null },
    status: { type: String, enum: DEP_STATUSES, default: "open" },
    keepWorking: { type: Boolean, default: false },
    events: [{ status: String, by: { type: ObjectId, ref: "User" }, at: Date, note: String }],
  },
  { timestamps: true },
);
export const Dependency = model("Dependency", dependencySchema);
export type DependencyDoc = InferSchemaType<typeof dependencySchema> & { _id: mongoose.Types.ObjectId };

// ── comments ───────────────────────────────────────────
const commentSchema = new Schema(
  {
    workItemId: { type: ObjectId, ref: "WorkItem", required: true, index: true },
    authorId: { type: ObjectId, ref: "User", required: true },
    body: { type: String, required: true },
    mentions: [{ type: ObjectId, ref: "User" }],
    editedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
export const Comment = model("Comment", commentSchema);

// ── activity (per-item history, TSK-9) ─────────────────
const activitySchema = new Schema(
  {
    workItemId: { type: ObjectId, ref: "WorkItem", required: true, index: true },
    actorId: { type: ObjectId, ref: "User", required: true },
    text: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
export const Activity = model("Activity", activitySchema);

// ── notifications ──────────────────────────────────────
const notificationSchema = new Schema(
  {
    userId: { type: ObjectId, ref: "User", required: true, index: true },
    type: { type: String, required: true },
    refId: { type: String, default: null },
    href: { type: String, default: null },
    text: { type: String, required: true },
    isRead: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 3600 });
export const Notification = model("Notification", notificationSchema);

// ── audit log ──────────────────────────────────────────
const auditSchema = new Schema({
  actorId: { type: ObjectId, ref: "User", required: true },
  entity: { type: String, required: true },
  entityId: { type: String, default: null },
  action: { type: String, required: true },
  assistantCommandId: { type: String, default: null, index: true },
  before: { type: Schema.Types.Mixed, default: null },
  after: { type: Schema.Types.Mixed, default: null },
  at: { type: Date, default: () => new Date() },
});
auditSchema.index({ at: 1 }, { expireAfterSeconds: 180 * 24 * 3600 });
export const AuditLog = model("AuditLog", auditSchema);

// ── settings (single document) ─────────────────────────
const settingsSchema = new Schema({
  key: { type: String, default: "global", unique: true },
  timezone: { type: String, default: "Asia/Kolkata" },
  autoPauseHours: { type: Number, default: 10 },
  deadlineBufferDays: { type: Number, default: 1 },
  overEstimateRemainderPct: { type: Number, default: 25 },
  withinEstimateTolerancePct: { type: Number, default: 10 },
  defaultHoursPerDay: { type: Number, default: 8 },
  defaultWorkDays: { type: [Number], default: [1, 2, 3, 4, 5] },
  lastBackupReminder: { type: Date, default: null },
});
export const Settings = model("Settings", settingsSchema);

// ── leave & holidays (userId null = global holiday) ───
const leaveSchema = new Schema(
  {
    userId: { type: ObjectId, ref: "User", default: null, index: true },
    from: { type: String, required: true },
    to: { type: String, required: true },
    note: { type: String, default: "" },
  },
  { timestamps: true },
);
export const Leave = model("Leave", leaveSchema);

// ── change requests & baselines ────────────────────────
const changeRequestSchema = new Schema({
  projectId: { type: ObjectId, ref: "Project", required: true, index: true },
  title: { type: String, required: true },
  reason: { type: String, required: true },
  changes: [Schema.Types.Mixed],
  appliedBy: { type: ObjectId, ref: "User", required: true },
  appliedAt: { type: Date, default: () => new Date() },
  baselineFrom: Number,
  baselineTo: Number,
  finishBefore: { type: String, default: null },
  finishAfter: { type: String, default: null },
  hoursBefore: Number,
  hoursAfter: Number,
  origin: { type: String, enum: [...ORIGINS, null], default: null },
  requestedBy: { type: String, default: null },
  requestedAt: { type: Date, default: null },
});
export const ChangeRequest = model("ChangeRequest", changeRequestSchema);

const baselineSchema = new Schema({
  projectId: { type: ObjectId, ref: "Project", required: true, index: true },
  version: { type: Number, required: true },
  startDate: Date,
  deadline: Date,
  items: [{ id: String, estimateHours: Number, assigneeId: String, plannedStartDate: String, plannedFinishDate: String }],
  totalHours: Number,
  projectedFinish: { type: String, default: null },
  createdAt: { type: Date, default: () => new Date() },
});
baselineSchema.index({ projectId: 1, version: 1 }, { unique: true });
export const Baseline = model("Baseline", baselineSchema);

// ── time corrections (TMR-8) ───────────────────────────
const timeCorrectionSchema = new Schema(
  {
    timeLogId: { type: ObjectId, ref: "TimeLog", required: true, index: true },
    workItemId: { type: ObjectId, ref: "WorkItem", required: true },
    requesterId: { type: ObjectId, ref: "User", required: true },
    originalStart: Date,
    originalEnd: Date,
    requestedStart: { type: Date, required: true },
    requestedEnd: { type: Date, required: true },
    reason: { type: String, required: true },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending", index: true },
    decidedBy: { type: ObjectId, ref: "User", default: null },
    decidedAt: { type: Date, default: null },
    decisionNote: { type: String, default: null },
  },
  { timestamps: true },
);
export const TimeCorrection = model("TimeCorrection", timeCorrectionSchema);

// ── web push subscriptions (NTF-3) ─────────────────────
const pushSubscriptionSchema = new Schema(
  {
    userId: { type: ObjectId, ref: "User", required: true, index: true },
    endpoint: { type: String, required: true, unique: true },
    keys: { p256dh: String, auth: String },
  },
  { timestamps: true },
);
export const PushSubscription = model("PushSubscription", pushSubscriptionSchema);

// ── QA issues (per task, append-only history) ──────────
const issueSchema = new Schema(
  {
    workItemId: { type: ObjectId, ref: "WorkItem", required: true, index: true },
    projectId: { type: ObjectId, ref: "Project", required: true, index: true },
    number: { type: Number, required: true },
    title: { type: String, required: true },
    description: { type: String, default: "" },
    severity: { type: String, enum: ["low", "medium", "high", "critical"], default: "medium" },
    status: { type: String, enum: ["open", "fixed", "verified", "reopened", "not_a_bug"], default: "open", index: true },
    createdBy: { type: ObjectId, ref: "User", required: true },
    events: [{ kind: { type: String, enum: ["status", "comment"] }, status: String, by: { type: ObjectId, ref: "User" }, at: Date, comment: String }],
  },
  { timestamps: true },
);
issueSchema.index({ workItemId: 1, number: 1 }, { unique: true });
export const Issue = model("Issue", issueSchema);
