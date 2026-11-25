import "server-only";
import mongoose, { Schema, type Model, type InferSchemaType } from "mongoose";

const handoff = new Schema({ operation: String, title: String, href: String, instructions: String }, { _id: false });
const message = new Schema({ role: { type: String, enum: ["user", "assistant"], required: true }, text: { type: String, maxlength: 12000, required: true }, handoffs: { type: [handoff], default: [] }, nextSteps: { type: [{ type: String, maxlength: 500 }], default: undefined, validate: (steps: string[] | undefined) => !steps || steps.length <= 5 } }, { _id: false });
const conversation = new Schema({
  ownerId: { type: String, required: true }, sessionHash: { type: String, required: true },
  messages: { type: [message], default: [] }, turns: { type: Number, default: 0 },
  leaseId: { type: String, default: "" }, leaseUntil: { type: Date, default: () => new Date(0) },
  expiresAt: { type: Date, required: true },
}, { timestamps: true });
conversation.index({ ownerId: 1, sessionHash: 1, updatedAt: -1 });
conversation.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
type ConversationDoc = InferSchemaType<typeof conversation>;
export const AssistantConversation = (mongoose.models.AssistantConversation as Model<ConversationDoc>) ?? mongoose.model("AssistantConversation", conversation);

const rate = new Schema({ _id: { type: String, required: true }, count: { type: Number, default: 0 }, expiresAt: { type: Date, required: true } });
rate.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
type RateDoc = InferSchemaType<typeof rate>;
export const AssistantRateLimit = (mongoose.models.AssistantRateLimit as Model<RateDoc>) ?? mongoose.model("AssistantRateLimit", rate);

const command = new Schema({
  _id: { type: String, required: true }, ownerId: { type: String, required: true }, sessionHash: { type: String, required: true },
  conversationId: { type: String, required: true }, command: { type: Schema.Types.Mixed, required: true },
  retainedUntil: { type: Date, required: true }, createdAt: { type: Date, default: Date.now },
}, { minimize: false });
command.index({ ownerId: 1, sessionHash: 1, conversationId: 1, createdAt: -1 });
command.index({ retainedUntil: 1 }, { expireAfterSeconds: 0 });
type CommandDoc = InferSchemaType<typeof command>;
export const AssistantCommand = (mongoose.models.AssistantCommand as Model<CommandDoc>) ?? mongoose.model("AssistantCommand", command);
