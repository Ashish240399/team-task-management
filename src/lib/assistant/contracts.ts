import { z } from "zod";
import { commandPreviewSchema } from "./command-contracts";

export const conversationIdSchema = z.string().regex(/^[a-f\d]{24}$/i);
export const chatRequestSchema = z.object({
  message: z.string().trim().min(1, "Enter a message.").max(4000, "Keep messages under 4,000 characters."),
  conversationId: conversationIdSchema.optional(),
}).strict();

// Only destinations implemented by this application; downloads require review in Settings.
const internalDestination = z.string().regex(/^\/(?:projects(?:\/[a-f\d]{24})?(?:\?new=1)?|items\/[a-f\d]{24}(?:\?tab=time)?|users(?:\/[a-f\d]{24})?|settings|workload|approvals|qa|notifications|reports(?:\/(?:timesheet|scorecard))?|audit|dashboard)$/i);
export const handoffSchema = z.object({
  operation: z.string(), title: z.string().max(200), href: internalDestination,
  instructions: z.string().max(1000),
}).strict();
export const assistantReplySchema = z.object({
  text: z.string().min(1).max(12000), handoffs: z.array(handoffSchema).max(6),
  nextSteps: z.array(z.string().trim().min(1).max(500)).max(5).optional(),
}).strict();
export const chatMessageSchema = z.object({
  role: z.enum(["user", "assistant"]), text: z.string().max(12000),
  handoffs: z.array(handoffSchema).max(6).default([]),
  nextSteps: z.array(z.string().trim().min(1).max(500)).max(5).optional(),
}).strict();
export const conversationSchema = z.object({
  id: conversationIdSchema, messages: z.array(chatMessageSchema).max(42),
  command: commandPreviewSchema.nullable().optional(),
}).strict();
export type Handoff = z.infer<typeof handoffSchema>;
export type AssistantReply = z.infer<typeof assistantReplySchema>;
export type ChatMessage = z.infer<typeof chatMessageSchema>;
export type Conversation = z.infer<typeof conversationSchema>;
export type AssistantAvailability = { enabled: boolean; reason?: string };

/** Best-effort defense for accidentally pasted common credential formats, not a secret vault. */
export function redactSecrets(text: string): string {
  return text
    .replace(/-----BEGIN [^-]*(?:PRIVATE KEY)-----[\s\S]*?-----END [^-]*PRIVATE KEY-----/g, "[REDACTED]")
    .replace(/\b(?:mongodb(?:\+srv)?|postgres(?:ql)?):\/\/[^\s]+/gi, "[REDACTED]")
    .replace(/\bBearer\s+[^\s,;]+/gi, "Bearer [REDACTED]")
    .replace(/\bsk-[a-zA-Z0-9_-]{16,}/g, "[REDACTED]")
    .replace(/((?:"|')?(?:password|passwd|api[_ -]?key|secret|(?:session[_ -]?)?token|cookie|OPENAI_API_KEY|MONGODB_URI|CREDENTIAL_ENC_KEY)(?:"|')?\s*(?::|=|\bis\b)\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi, "$1[REDACTED]");
}
