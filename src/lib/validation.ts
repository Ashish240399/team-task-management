import { z } from "zod";
import { isCalendarDate, MAX_SPRINT_DAYS, sprintAllocation } from "./domain/sprints";

const objectId = (msg: string) => z.string().regex(/^[0-9a-f]{24}$/i, msg);
const isoDate = (msg: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, msg).refine(isCalendarDate, msg).meta({ format: "date" });
const calendarDate = z.string().refine(isCalendarDate, "Pick a valid date").meta({ format: "date" });
export const sprintSchema = z.object({
  name: z.string().trim().min(1, "Enter a sprint name").max(100), startDate: calendarDate, rescheduleWork: z.boolean().default(false),
  durationDays: z.number().int().min(1).max(MAX_SPRINT_DAYS).optional().describe("Total working days; defaults to 10 (fixed 6 Development / 3 QA / 1 Deployment)."),
  developmentDays: z.number().int().min(0).optional().describe("Required for a non-10-day sprint. Development working days; 0 omits this phase."),
  qaDays: z.number().int().min(0).optional().describe("Required for a non-10-day sprint. QA and bug-fix working days; 0 omits this phase."),
  deploymentDays: z.number().int().min(0).optional().describe("Required for a non-10-day sprint. Deployment / DevOps working days; 0 omits this phase. All three allocations must total durationDays."),
}).superRefine((value, ctx) => {
  try { sprintAllocation(value.durationDays, value); }
  catch (error) { ctx.addIssue({ code: "custom", path: ["developmentDays"], message: (error as Error).message }); }
});
export const scheduleFields = z.object({
  sprintId: objectId("Pick a sprint").optional(),
  plannedStartDate: calendarDate.nullable().optional(),
  plannedFinishDate: calendarDate.nullable().optional(),
});
export const itemDatesSchema = z.object({
  plannedStartDate: calendarDate,
  plannedFinishDate: calendarDate,
}).strict().refine(value => value.plannedFinishDate >= value.plannedStartDate, {
  message: "Development finish must be on or after its start", path: ["plannedFinishDate"],
});
export const PRIORITIES = ["low", "medium", "high", "critical"] as const;
export const PROJECT_STATUSES = ["planning", "active", "on_hold", "completed", "cancelled"] as const;

export const ORIGIN_VALUES = ["original", "late_stakeholder", "late_missed"] as const;
/** Who asked for the work, when they asked, and whether it's original scope or late. */
export const requestFields = z.object({
  origin: z.enum(ORIGIN_VALUES),
  requestedBy: z.string().trim().min(1, "Who asked for this?").max(80),
  requestedAt: z.string().refine((s) => !Number.isNaN(Date.parse(s)), "Pick when it was requested").refine((s) => Date.parse(s) <= Date.now() + 60_000, "Requested on can't be in the future"),
});

export const userSchema = z.object({
  name: z.string().trim().min(1, "Enter a name"),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._-]{3,32}$/, "Username: 3–32 letters, numbers, dots, dashes or underscores"),
  email: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  roles: z.array(z.enum(["member", "qa", "product_manager"])).min(1, "Pick at least one role")
    .refine(roles => !roles.includes("product_manager") || roles.length === 1, "Product Manager is a standalone read-only role")
    .describe("Use member for Developer, qa for QA, or product_manager alone for global read-only access without Assistant."),
  password: z.string().min(8, "Password must be at least 8 characters"),
  capacityHoursPerDay: z.coerce.number().min(1).max(16).default(8),
});

export const userUpdateSchema = userSchema.omit({ password: true, username: true });
export const ownCredentialsSchema = z.object({
  username: userSchema.shape.username,
  currentPassword: z.string().min(1, "Enter your current password.").max(1000),
  newPassword: userSchema.shape.password.max(1000).optional(),
});

export const projectSchema = z
  .object({
    name: z.string().trim().min(1, "Enter a project name"),
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,10}$/, "Code: 2–10 letters or numbers"),
    description: z.string().trim().default(""),
    priority: z.enum(PRIORITIES),
    status: z.enum(PROJECT_STATUSES).default("planning"),
    startDate: isoDate("Pick a start date"),
    deadline: isoDate("Pick a deadline"),
    memberIds: z.array(objectId("Invalid member")).default([]),
    requestedBy: requestFields.shape.requestedBy.optional(),
    requestedAt: requestFields.shape.requestedAt.optional(),
  })
  .refine((p) => p.deadline >= p.startDate, { message: "The deadline must be on or after the start date", path: ["deadline"] });

export const projectEditSchema = z.object({
  name: z.string().trim().min(1, "Enter a project name"),
  description: z.string().trim().default(""),
  priority: z.enum(PRIORITIES),
  status: z.enum(PROJECT_STATUSES),
  memberIds: z.array(objectId("Invalid member")).default([]),
});

export const dateChangeSchema = z.object({
  field: z.enum(["startDate", "deadline"]),
  to: isoDate("Pick a date"),
  reason: z.string().trim().min(1, "Say why the date is changing"),
});

export const itemSchema = z.object({
  title: z.string().trim().min(1, "Enter a title").max(200, "Keep the title under 200 characters"),
  description: z.string().trim().default(""),
  priority: z.enum(PRIORITIES),
  assigneeId: z.preprocess((value: string | null | undefined) => value === "" ? null : value, objectId("Pick a valid developer").nullable().default(null)),
  estimateHours: z.coerce
    .number()
    .positive("Estimate must be more than 0 hours")
    .max(500)
    .refine((h) => Number.isInteger(h * 4), "Use 0.25 hour steps (15 minutes)"),
  qaRequired: z.boolean().default(true),
  rescheduleSubtasks: z.boolean().default(false),
}).merge(requestFields.partial()).merge(scheduleFields);

export const proposeSchema = z.object({
  title: z.string().trim().min(1, "Enter a title").max(200, "Keep the title under 200 characters"),
  description: z.string().trim().default(""),
  estimateHours: itemSchema.shape.estimateHours,
  plannedStartDate: calendarDate,
  plannedFinishDate: calendarDate,
  reason: z.string().trim().max(2000).default(""),
}).refine((value) => value.plannedFinishDate >= value.plannedStartDate, {
  message: "Development finish must be on or after its start", path: ["plannedFinishDate"],
});

export const taskProposalSchema = proposeSchema.safeExtend({
  sprintId: objectId("Choose a sprint"),
}).strict();

export const dependencySchema = z.object({
  providerId: objectId("Pick a teammate").optional(),
  externalProviderName: z.string().trim().min(1, "Enter the contact name").max(120).optional().describe("Name of a person or team outside the project. Supply this or providerId."),
  description: z.string().trim().min(1, "Describe what you need"),
  neededBy: z.union([isoDate("Pick a date"), z.literal("")]).optional(),
  keepWorking: z.boolean().default(false),
}).refine(input => Boolean(input.providerId) !== Boolean(input.externalProviderName), {
  path: ["externalProviderName"], message: "Choose a teammate or enter one external contact name.",
});

export const commentSchema = z.object({ body: z.string().trim().min(1, "Write something").max(5000) });

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM");
const hours = (min = 0.25) =>
  z.coerce.number().min(min, `At least ${min} h`).max(500).refine((h) => Number.isInteger(h * 4), "Use 0.25 hour steps (15 minutes)");

export const manualEntrySchema = z.object({
  itemId: objectId("Pick an item"),
  date: isoDate("Pick a date"),
  start: hhmm,
  end: hhmm,
  reason: z.string().trim().min(1, "Say why the timer wasn't used"),
});

export const correctionSchema = z.object({
  date: isoDate("Pick a date"),
  start: hhmm,
  end: hhmm,
  reason: z.string().trim().min(1, "Say what's wrong with this entry"),
});

export const leaveSchema = z
  .object({
    userId: objectId("Pick a person").nullable(),
    from: isoDate("Pick a start date"),
    to: isoDate("Pick an end date"),
    note: z.string().trim().default(""),
  })
  .refine((l) => l.to >= l.from, { message: "The end date must be on or after the start date", path: ["to"] });

export const settingsSchema = z.object({
  // BUG-18: messages name the field and the allowed range.
  autoPauseHours: z.coerce.number().min(1, "Auto-pause must be 1–24 hours").max(24, "Auto-pause must be 1–24 hours"),
  deadlineBufferDays: z.coerce.number().int("Deadline buffer must be whole days").min(0, "Deadline buffer must be 0–30 days").max(30, "Deadline buffer must be 0–30 days"),
  overEstimateRemainderPct: z.coerce.number().min(0, "Over-estimate remainder must be 0–200%").max(200, "Over-estimate remainder must be 0–200%"),
  withinEstimateTolerancePct: z.coerce.number().min(0, "Tolerance must be 0–100%").max(100, "Tolerance must be 0–100%"),
  defaultHoursPerDay: z.coerce.number().min(1, "Default hours per day must be 1–16").max(16, "Default hours per day must be 1–16"),
  defaultWorkDays: z.array(z.number().int().min(0).max(6)).min(1, "Pick at least one working day"),
});

const change = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("add"),
    tempId: z.string().min(1),
    title: z.string().trim().min(1, "Every new item needs a title").max(200, "Keep titles under 200 characters"),
    description: z.string().trim().optional(),
    assigneeId: itemSchema.shape.assigneeId,
    estimateHours: hours(),
    priority: z.enum(PRIORITIES),
    sprintId: scheduleFields.shape.sprintId,
    plannedStartDate: scheduleFields.shape.plannedStartDate,
    plannedFinishDate: scheduleFields.shape.plannedFinishDate,
  }),
  z.object({ kind: z.literal("remove"), itemId: objectId("Invalid item") }),
  z.object({ kind: z.literal("reestimate"), itemId: objectId("Invalid item"), estimateHours: hours() }),
]);

export const changeRequestSchema = z
  .object({
    title: z.string().trim().min(1, "Give the change request a title"),
    reason: z.string().trim().min(1, "Say why the scope is changing"),
    changes: z.array(change).min(1, "Add at least one change"),
  })
  .merge(requestFields);

export const issueSchema = z.object({
  title: z.string().trim().min(1, "Give the issue a short title").max(140),
  description: z.string().trim().max(5000).default(""),
  severity: z.enum(["low", "medium", "high", "critical"]).default("medium"),
});

export const issueCommentSchema = z.object({ comment: z.string().trim().min(1, "Write a comment").max(5000) });
