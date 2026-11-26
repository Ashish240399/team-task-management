import "server-only";
import mongoose, { Schema } from "mongoose";

// The only payload is normalized task data. Never put File/Buffer/base64/workbook objects here.
const schema = new Schema({
  _id: { type: String, required: true }, ownerId: { type: String, required: true }, sessionHash: { type: String, required: true },
  projectId: { type: String, required: true }, status: { type: String, enum: ["pending", "succeeded", "cancelled"], required: true },
  fingerprint: { type: String, required: true }, rows: { type: [Schema.Types.Mixed], default: undefined },
  assistant: { type: new Schema({ conversationId: { type: String, required: true }, commandId: { type: String, required: true } }, { _id: false }), default: undefined }, receipt: Schema.Types.Mixed,
  expiresAt: { type: Date, required: true }, retainedUntil: { type: Date, required: true },
}, { minimize: false });
schema.index({ retainedUntil: 1 }, { expireAfterSeconds: 0 });
export const TaskImportDraft = mongoose.models.TaskImportDraft ?? mongoose.model("TaskImportDraft", schema);
