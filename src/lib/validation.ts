import { z } from "zod";

const objectId = (msg: string) => z.string().regex(/^[0-9a-f]{24}$/i, msg);
const isoDate = (msg: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, msg);
export const PRIORITIES = ["low", "medium", "high", "critical"] as const;
export const PROJECT_STATUSES = ["planning", "active", "on_hold", "completed", "cancelled"] as const;

export const userSchema = z.object({
  name: z.string().trim().min(1, "Enter a name"),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._-]{3,32}$/, "Username: 3–32 letters, numbers, dots, dashes or underscores"),
  email: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  roles: z.array(z.enum(["member", "qa"])).min(1, "Pick at least one role"),
  password: z.string().min(8, "Password must be at least 8 characters"),
  capacityHoursPerDay: z.coerce.number().min(1).max(16).default(8),
});

export const userUpdateSchema = userSchema.omit({ password: true, username: true });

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
  title: z.string().trim().min(1, "Enter a title"),
  description: z.string().trim().default(""),
  priority: z.enum(PRIORITIES),
  assigneeId: objectId("Pick who will do this"),
  estimateHours: z.coerce
    .number()
    .positive("Estimate must be more than 0 hours")
    .max(500)
    .refine((h) => Number.isInteger(h * 4), "Use 0.25 hour steps (15 minutes)"),
  qaRequired: z.boolean().default(true),
});

export const proposeSchema = z.object({
  title: z.string().trim().min(1, "Enter a title"),
  description: z.string().trim().default(""),
});

export const dependencySchema = z.object({
  providerId: objectId("Pick a person"),
  description: z.string().trim().min(1, "Describe what you need"),
  neededBy: z.union([isoDate("Pick a date"), z.literal("")]).optional(),
  keepWorking: z.boolean().default(false),
});

export const commentSchema = z.object({ body: z.string().trim().min(1, "Write something").max(5000) });
