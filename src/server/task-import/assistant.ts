import "server-only";
import { AssistantCommand, AssistantConversation } from "@/server/assistant/models";
import { commandRepository } from "@/server/assistant/command-repository";
import type { AssistantIdentity } from "@/server/assistant/store";
import type { ImportAssistant, ImportReceipt } from "@/lib/task-import";
import { discardAssistantImports } from "./discard";
import { ImportError } from "./service";

export function importAssistantAdapter(identity: AssistantIdentity) {
  const owner = { ownerId: identity.userId, sessionHash: identity.sessionHash };
  async function current(reference: ImportAssistant, projectId?: string) {
    const conversation = await AssistantConversation.exists({ _id: reference.conversationId, ...owner, expiresAt: { $gt: new Date() }, leaseUntil: { $lte: new Date() } });
    if (!conversation) throw new ImportError("This conversation is unavailable or busy. Wait for the chat to finish and try again.", 409);
    const command = await commandRepository.get(identity, reference.conversationId, reference.commandId);
    if (!command || command.id !== reference.commandId || command.conversationId !== reference.conversationId || command.ownerId !== identity.userId || command.sessionHash !== identity.sessionHash || command.operation !== "importTasksFromXlsx" || command.browser !== "xlsx" || command.status !== "awaiting_browser" || !Number.isFinite(Date.parse(command.expiresAt)) || Date.parse(command.expiresAt) <= Date.now() || typeof command.fields.projectId !== "string" || projectId && command.fields.projectId !== projectId) throw new ImportError("This XLSX import command is unavailable or expired. Prepare it again in chat.", 409);
    return command;
  }
  return {
    async assertAssistant(reference: ImportAssistant, projectId: string) { await current(reference, projectId); },
    async finishAssistant(reference: ImportAssistant, receipt: ImportReceipt | null) {
      const command = await current(reference, receipt?.projectId);
      const result = receipt ? { text: `${receipt.count} task${receipt.count === 1 ? "" : "s"} imported from XLSX.`, href: receipt.href } : { text: "XLSX task import cancelled. No tasks were created." };
      // Both writes participate in the same outer transaction as task creation and the import receipt.
      const conversationUpdate = await AssistantConversation.updateOne({ _id: reference.conversationId, ...owner, expiresAt: { $gt: new Date() }, leaseUntil: { $lte: new Date() } }, { $push: { messages: { role: "assistant", text: result.text, handoffs: [] } } });
      if (!conversationUpdate.modifiedCount) throw new ImportError("The conversation changed. Refresh the chat before confirming again.", 409);
      const commandUpdate = await AssistantCommand.updateOne({ _id: reference.commandId, ...owner, conversationId: reference.conversationId, "command.status": "awaiting_browser", "command.revision": command.revision }, { $set: { "command.status": receipt ? "succeeded" : "cancelled", "command.result": result }, $inc: { "command.revision": 1 } });
      if (!commandUpdate.modifiedCount) throw new ImportError("The import command changed. Refresh the chat before confirming again.", 409);
      await discardAssistantImports(identity, reference.conversationId, reference.commandId);
    },
  };
}
