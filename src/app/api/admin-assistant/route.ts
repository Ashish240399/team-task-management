import { z } from "zod";
import { sessionUnauthorized } from "@/lib/session-response";
import { chatRequestSchema, conversationIdSchema, redactSecrets } from "@/lib/assistant/contracts";
import { UserError } from "@/server/auth";
import { projectCards, usersAdmin, projectDetail, itemDetail } from "@/server/queries";
import { getSettings } from "@/server/work";
import { workDateOf } from "@/lib/domain/time";
import { assistantIdentity, verifyAssistantIdentity } from "@/server/assistant/identity";
import { acquireConversation, consumeRateLimit, deleteConversation, latestConversation, releaseConversation, saveReply } from "@/server/assistant/store";
import { AssistantError, assertAssistantEnabled } from "@/server/assistant/policy";
import { runAssistant } from "@/server/assistant/agent";
import { createAssistantModel } from "@/server/assistant/model";
import { commandsFor, resolveFor } from "@/server/assistant/runtime";
import { deleteConversationCommands } from "@/server/assistant/command-repository";
import { commandDecisionSchema, type CommandPreview } from "@/lib/assistant/command-contracts";
import type { AssistantIdentity } from "@/server/assistant/store";
import type { AssistantReply, ChatMessage } from "@/lib/assistant/contracts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });

async function respond(work: () => Promise<Response>) {
  try { return await work(); }
  catch (error) {
    if (error instanceof AssistantError) return error.status === 401 ? sessionUnauthorized(error.message) : json({ error: error.message }, error.status);
    if (error instanceof UserError) return json({ error: error.message }, 403);
    if (error instanceof z.ZodError || error instanceof SyntaxError) return json({ error: "Please check your message and start a new chat if needed." }, 400);
    // Provider and DB errors can include prompts, keys or records. Never echo or log raw exceptions here.
    return json({ error: "The assistant could not finish this request. Please try again. Your existing forms are available." }, 502);
  }
}

function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (origin !== new URL(request.url).origin || request.headers.get("sec-fetch-site") === "cross-site") throw new AssistantError("Only same-origin assistant requests are allowed.", 403);
}

async function readBody(request: Request) {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new AssistantError("Send a JSON request.", 415);
  const reader = request.body?.getReader();
  if (!reader) throw new AssistantError("Enter a message.");
  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 16384) { await reader.cancel(); throw new AssistantError("This request is too large. Keep messages under 4,000 characters.", 413); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export async function GET() {
  return respond(async () => {
    const identity = await assistantIdentity();
    const conversation = await latestConversation(identity);
    return json({ conversation: conversation ? { ...conversation, command: await (await commandsFor(identity)).current(conversation.id) } : null });
  });
}

export async function POST(request: Request) {
  return respond(async () => {
    sameOrigin(request);
    const identity = await assistantIdentity();
    const parsed = chatRequestSchema.safeParse(await readBody(request));
    if (!parsed.success) throw new AssistantError(parsed.error.issues.some(issue => issue.path[0] === "message" && issue.code === "too_small") ? "Enter a message." : "Check your message (up to 4,000 characters) and conversation details.");
    const input = parsed.data;
    assertAssistantEnabled();
    const explicitDecision = /^(confirm(?: action)?|cancel(?: action)?|never mind)[.!]?$/i.test(input.message);
    const conversation = await acquireConversation(identity, input.conversationId, explicitDecision);
    let saved = false;
    try {
      await consumeRateLimit(identity);
      const message = redactSecrets(input.message);
      const commands = await commandsFor(identity);
      const pending = await commands.current(conversation.id);
      const queued = conversation.messages.findLast(entry => entry.role === "assistant")?.nextSteps;
      if (explicitDecision && (!pending || ["cancelled", "stale", "needs_input"].includes(pending.status))) {
        const reply: AssistantReply = { ...(!/^(cancel|never mind)/i.test(message) && queued?.length ? { nextSteps: queued } : {}), text: pending && !/^(cancel|never mind)/i.test(message) ? "There is no ready action to confirm. Reply with the missing or corrected details first." : "There is nothing to confirm or cancel. Tell me what you would like to do next.", handoffs: [] };
        // An incomplete draft can still be cancelled.
        if (!pending || !/^(cancel|never mind)/i.test(message) || pending.status === "cancelled") {
          await saveReply(identity, conversation.id, conversation.leaseId, message, reply);
          saved = true;
          return json({ id: conversation.id, messages: [...conversation.messages, { role: "user", text: message, handoffs: [] }, { role: "assistant", ...reply }], command: pending });
        }
      }
      if (explicitDecision && pending) {
        if (/^(cancel|never mind)/i.test(message)) {
          const command = await commands.cancel(conversation.id, pending.id, pending.revision);
          const result = await saveCommandReply(identity, conversation, command, message);
          saved = true; return json(result);
        }
        if (pending.status === "ready" && pending.secureInputs?.some(field => field.required)) {
          const reply: AssistantReply = { ...(queued?.length ? { nextSteps: queued } : {}), text: "Enter the password in the secure card below (or generate one), then choose Confirm action. Never enter credentials in a chat message.", handoffs: [] };
          await saveReply(identity, conversation.id, conversation.leaseId, message, reply);
          saved = true;
          return json({ id: conversation.id, messages: [...conversation.messages, { role: "user", text: message, handoffs: [] }, { role: "assistant", ...reply }], command: pending });
        }
        if (pending.status === "ready" && !pending.secureInputs?.some(field => field.required) || ["succeeded", "failed", "unknown", "awaiting_browser"].includes(pending.status)) {
          const result = await commands.confirm(conversation.id, pending.id, pending.revision);
          const updated = await saveCommandReply(identity, conversation, result.command, message, pending.status === "ready" && !("signedOut" in result && result.signedOut));
          saved = true;
          return json({ ...updated, ...("sensitiveResult" in result ? { sensitiveResult: result.sensitiveResult } : {}), ...("signedOut" in result ? { signedOut: result.signedOut } : {}) });
        }
      }
      let reply: AssistantReply;
      try {
        const continuation = pending?.status === "succeeded" ? conversation.messages.findLast(entry => entry.role === "assistant")?.nextSteps : undefined;
        reply = await runTurn(identity, [...conversation.messages, { role: "user", text: message, handoffs: [] }], pending, AbortSignal.any([request.signal, AbortSignal.timeout(55_000)]), conversation.id, continuation);
      } finally {
        // An attempted correction revokes the old approval even when the model cannot prepare its replacement.
        const correcting = /^(?:change|correct|make|use|set|replace|actually|instead|update|add|remove)\b|\b(?:instead|should be)\b/i.test(message);
        if (pending?.status === "ready" && correcting) {
          const current = await commands.current(conversation.id);
          if (current?.id === pending.id && current.revision === pending.revision) await commands.invalidate(conversation.id, "The requested correction needs clarification. Review a fresh preview before confirming.");
        }
      }
      await verifyAssistantIdentity(identity);
      await saveReply(identity, conversation.id, conversation.leaseId, message, reply);
      saved = true;
      return json({ id: conversation.id, messages: [...conversation.messages, { role: "user", text: message, handoffs: [] }, { role: "assistant", ...reply }], command: await commands.current(conversation.id) });
    } finally {
      if (!saved) await releaseConversation(identity, conversation.id, conversation.leaseId).catch(() => {});
    }
  });
}

async function runTurn(identity: AssistantIdentity, history: ChatMessage[], pending: CommandPreview | null, signal: AbortSignal, conversationId: string, continuationSteps?: string[]) {
  const { timezone } = await getSettings();
  const commands = await commandsFor(identity);
  // Each tool remains tied to the owned conversation, never a model-supplied conversation ID.
  return runAssistant(history, {
    authorize: () => verifyAssistantIdentity(identity),
    reads: { projects: projectCards, users: usersAdmin, project: projectDetail, item: itemDetail },
    model: createAssistantModel(), timezone, today: workDateOf(new Date(), timezone), pendingCommand: pending, continuationSteps,
    actions: { describe: commands.describe, query: commands.query,
      prepare: (operation, fields, replaceDraft) => commands.prepare(conversationId, operation, fields, replaceDraft),
      cancel: async () => { const command = await commands.current(conversationId); if (!command) throw new AssistantError("There is no pending action to cancel.", 409); return commands.cancel(conversationId, command.id, command.revision); } },
    resolve: resolveFor(identity),
  }, signal);
}

async function saveCommandReply(identity: AssistantIdentity, conversation: { id: string; leaseId: string; messages: ChatMessage[] }, command: CommandPreview, message: string, resume = false) {
  let reply: AssistantReply = { text: command.result?.text ?? (command.status === "needs_input" ? command.missing.map(m => m.message).join("\n") : "Review the action details below."), handoffs: [] };
  const queued = conversation.messages.findLast(entry => entry.role === "assistant")?.nextSteps ?? [];
  let current = command;
  if (resume && queued.length && command.status === "succeeded") {
    try {
      const next = await runTurn(identity, [...conversation.messages, { role: "user", text: message, handoffs: [] }, { role: "assistant", ...reply }], command, AbortSignal.timeout(45_000), conversation.id, queued);
      reply = { ...next, text: `${reply.text}\n${next.text}` };
      current = await (await commandsFor(identity)).current(conversation.id) ?? command;
    } catch {
      // The confirmed step succeeded; failure to prepare the next one must not suggest a retry of it.
      reply = { text: `${reply.text}\nI could not prepare the next step yet. Still requested: ${queued.join("; ")}. Reply to continue.`, handoffs: [], nextSteps: queued };
      current = await (await commandsFor(identity)).current(conversation.id) ?? command;
    }
  } else if (queued.length && ["ready", "needs_input", "stale", "failed", "unknown", "awaiting_browser"].includes(command.status)) reply.nextSteps = queued;
  await saveReply(identity, conversation.id, conversation.leaseId, message, reply);
  return { id: conversation.id, messages: [...conversation.messages, { role: "user" as const, text: message, handoffs: [] }, { role: "assistant" as const, ...reply }], command: current };
}

export async function PATCH(request: Request) {
  return respond(async () => {
    sameOrigin(request);
    const identity = await assistantIdentity();
    const input = commandDecisionSchema.parse(await readBody(request));
    if (input.decision === "confirm") assertAssistantEnabled();
    const conversation = await acquireConversation(identity, input.conversationId, true);
    let saved = false;
    try {
      if (input.decision === "confirm") await consumeRateLimit(identity);
      const commands = await commandsFor(identity);
      const before = await commands.current(conversation.id);
      const result = input.decision === "confirm" ? await commands.confirm(conversation.id, input.commandId, input.revision, input.secretValues) : { command: await commands.cancel(conversation.id, input.commandId, input.revision) };
      const updated = await saveCommandReply(identity, conversation, result.command, input.decision === "confirm" ? "Confirm action" : "Cancel action", before?.id === input.commandId && before.status === "ready" && !("signedOut" in result && result.signedOut));
      saved = true;
      return json({ conversation: updated, ...("sensitiveResult" in result ? { sensitiveResult: result.sensitiveResult } : {}), ...("signedOut" in result ? { signedOut: result.signedOut } : {}) });
    } finally { if (!saved) await releaseConversation(identity, conversation.id, conversation.leaseId).catch(() => {}); }
  });
}

export async function DELETE(request: Request) {
  return respond(async () => {
    sameOrigin(request);
    const identity = await assistantIdentity();
    const input = z.object({ conversationId: conversationIdSchema }).strict().parse(await readBody(request));
    await deleteConversation(identity, input.conversationId);
    await deleteConversationCommands(identity, input.conversationId);
    return json({ ok: true });
  });
}
