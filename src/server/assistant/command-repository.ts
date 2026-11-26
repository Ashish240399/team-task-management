import "server-only";
import { discardAssistantImports } from "@/server/task-import/discard";
import { connectDb } from "@/server/db";
import { AssistantCommand } from "./models";
import { AssistantError } from "./policy";
import type { AssistantIdentity } from "./store";
import type { CommandRepository, StoredCommand } from "./commands";

const owner = (identity: AssistantIdentity, conversationId: string) => ({ ownerId: identity.userId, sessionHash: identity.sessionHash, conversationId, retainedUntil: { $gt: new Date() } });

export const commandRepository: CommandRepository = {
  async current(identity, conversationId) {
    await connectDb();
    const doc = await AssistantCommand.findOne(owner(identity, conversationId)).sort({ createdAt: -1, _id: -1 }).lean();
    return doc?.command as StoredCommand | null ?? null;
  },
  async get(identity, conversationId, id) {
    await connectDb();
    const doc = await AssistantCommand.findOne({ _id: id, ...owner(identity, conversationId) }).lean();
    return doc?.command as StoredCommand | null ?? null;
  },
  async save(identity, command, previousRevision) {
    await connectDb();
    if (previousRevision === undefined) {
      await AssistantCommand.create({ _id: command.id, ownerId: identity.userId, sessionHash: identity.sessionHash, conversationId: command.conversationId, command, retainedUntil: new Date(command.retainedUntil), createdAt: new Date(command.createdAt) });
      return;
    }
    const result = await AssistantCommand.updateOne({ _id: command.id, ...owner(identity, command.conversationId), "command.revision": previousRevision, "command.status": { $in: ["needs_input", "ready", "stale", "awaiting_browser"] } }, { $set: { command } });
    if (!result.modifiedCount) throw new AssistantError("This command changed. Refresh the conversation and review its current preview.", 409);
  },
  async claim(identity, conversationId, id, revision) {
    await connectDb();
    const doc = await AssistantCommand.findOneAndUpdate({ _id: id, ...owner(identity, conversationId), "command.revision": revision, "command.status": "ready", "command.expiresAt": { $gt: new Date().toISOString() } }, { $set: { "command.status": "running" } }, { new: true }).lean();
    return doc?.command as StoredCommand | null ?? null;
  },
  async finish(identity, command) {
    const result = await AssistantCommand.updateOne({ _id: command.id, ...owner(identity, command.conversationId), "command.status": "running" }, { $set: { command } });
    if (!result.modifiedCount) throw new AssistantError("The action outcome could not be recorded. Check the affected records before trying again.", 409);
  },
};

export async function deleteConversationCommands(identity: AssistantIdentity, conversationId: string) {
  await connectDb();
  await discardAssistantImports(identity, conversationId);
  await AssistantCommand.deleteMany({ ownerId: identity.userId, sessionHash: identity.sessionHash, conversationId });
}
