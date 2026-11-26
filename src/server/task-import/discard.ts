import "server-only";
import { TaskImportDraft } from "./models";
import type { AssistantIdentity } from "@/server/assistant/store";

/** Used by chat cancellation, completion and clearing; never retain abandoned normalized rows. */
export async function discardAssistantImports(identity: AssistantIdentity, conversationId: string, commandId?: string) {
  await TaskImportDraft.updateMany({ ownerId: identity.userId, sessionHash: identity.sessionHash, "assistant.conversationId": conversationId, ...(commandId ? { "assistant.commandId": commandId } : {}), status: "pending" }, { $set: { status: "cancelled", retainedUntil: new Date(Date.now() + 24 * 60 * 60000) }, $unset: { rows: "" } });
}
