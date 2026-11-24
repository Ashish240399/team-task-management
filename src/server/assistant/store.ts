import "server-only";
import { randomUUID } from "node:crypto";
import { connectDb } from "@/server/db";
import { conversationSchema, type AssistantReply, type ChatMessage } from "@/lib/assistant/contracts";
import { AssistantConversation, AssistantRateLimit } from "./models";
import { AssistantError } from "./policy";

export type AssistantIdentity = { userId: string; sessionHash: string };
const ownership = (identity: AssistantIdentity) => ({ ownerId: identity.userId, sessionHash: identity.sessionHash, expiresAt: { $gt: new Date() } });
const dto = (doc: { _id: unknown; messages: unknown }) => conversationSchema.parse({ id: String(doc._id), messages: doc.messages });

export async function consumeRateLimit(identity: AssistantIdentity) {
  await connectDb();
  const bucket = Math.floor(Date.now() / 60000);
  try {
    await AssistantRateLimit.findOneAndUpdate(
      { _id: `${identity.userId}:${bucket}`, count: { $lt: 10 } },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((bucket + 2) * 60000) } },
      { upsert: true, new: true, setDefaultsOnInsert: false },
    );
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw new AssistantError("Too many assistant requests. Wait a minute and try again.", 429);
    throw error;
  }
}

export async function latestConversation(identity: AssistantIdentity) {
  await connectDb();
  const doc = await AssistantConversation.findOne(ownership(identity)).sort({ updatedAt: -1 }).lean();
  return doc ? dto(doc) : null;
}

export async function acquireConversation(identity: AssistantIdentity, id?: string, isDecision = false) {
  await connectDb();
  const leaseId = randomUUID();
  const leaseUntil = new Date(Date.now() + 90_000);
  if (!id) {
    const doc = await AssistantConversation.create({ ownerId: identity.userId, sessionHash: identity.sessionHash, messages: [], turns: 0, leaseId, leaseUntil, expiresAt: new Date(Date.now() + 7 * 86400000) });
    return { id: String(doc._id), leaseId, messages: [] as ChatMessage[] };
  }
  const doc = await AssistantConversation.findOneAndUpdate(
    { _id: id, ...ownership(identity), turns: { $lt: isDecision ? 21 : 20 }, leaseUntil: { $lte: new Date() } },
    { $set: { leaseId, leaseUntil } }, { new: true },
  );
  if (!doc) {
    const existing = await AssistantConversation.findOne({ _id: id, ...ownership(identity) }).lean();
    if (!existing) throw new AssistantError("This conversation is unavailable. Start a new conversation.", 404);
    if (existing.turns >= 20) throw new AssistantError("This chat reached 20 turns. Clear it to start a new conversation.", 409);
    throw new AssistantError("A reply is already being prepared. Please wait and try again.", 409);
  }
  return { ...dto(doc.toObject()), leaseId };
}

export async function saveReply(identity: AssistantIdentity, id: string, leaseId: string, message: string, reply: AssistantReply) {
  const result = await AssistantConversation.updateOne(
    { _id: id, ...ownership(identity), leaseId, leaseUntil: { $gt: new Date() } },
    { $push: { messages: { $each: [{ role: "user", text: message, handoffs: [] }, { role: "assistant", ...reply }] } }, $inc: { turns: 1 }, $set: { leaseId: "", leaseUntil: new Date(0) } },
  );
  if (!result.modifiedCount) throw new AssistantError("The conversation changed or expired. Refresh and try again.", 409);
}

export async function releaseConversation(identity: AssistantIdentity, id: string, leaseId: string) {
  await AssistantConversation.updateOne({ _id: id, ...ownership(identity), leaseId }, { $set: { leaseId: "", leaseUntil: new Date(0) } });
}

export async function deleteConversation(identity: AssistantIdentity, id: string) {
  await connectDb();
  const result = await AssistantConversation.deleteOne({ _id: id, ...ownership(identity), leaseUntil: { $lte: new Date() } });
  if (!result.deletedCount) throw new AssistantError("The chat is unavailable or still preparing a reply. Refresh and try again.", 409);
}
