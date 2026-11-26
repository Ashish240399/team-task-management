import { z } from "zod";

export const commandStatusSchema = z.enum(["needs_input", "ready", "running", "awaiting_browser", "succeeded", "failed", "cancelled", "stale", "unknown"]);
export const commandPreviewSchema = z.object({
  id: z.string().uuid(), operation: z.string(), title: z.string(), revision: z.number().int().positive(),
  status: commandStatusSchema, fields: z.record(z.string(), z.unknown()),
  missing: z.array(z.object({ field: z.string(), message: z.string() })),
  display: z.array(z.object({ label: z.string(), value: z.string() })),
  secretFields: z.array(z.string()), secureInputs: z.array(z.object({ name: z.string(), label: z.string(), required: z.boolean() })).default([]),
  browser: z.enum(["push", "export", "csv", "xlsx"]).optional(), expiresAt: z.string(),
  result: z.object({ text: z.string(), href: z.string().regex(/^\/(?!\/)[a-zA-Z0-9/?=&_-]*$/).optional() }).optional(),
}).strict();
export const commandDecisionSchema = z.object({
  conversationId: z.string().regex(/^[a-f\d]{24}$/i), commandId: z.string().uuid(), revision: z.number().int().positive(),
  decision: z.enum(["confirm", "cancel"]), secretValues: z.record(z.string(), z.string().max(1000)).optional(),
}).strict();
export type CommandPreview = z.infer<typeof commandPreviewSchema>;
export type CommandStatus = CommandPreview["status"];
