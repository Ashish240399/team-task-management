import "server-only";
import mongoose, { Schema, type Model } from "mongoose";
import { connectDb } from "@/server/db";

const { ObjectId, Mixed } = Schema.Types;

// `minimize: false` keeps `{}` bodies; an omitted body stays absent and an explicit null stays null.
const requestSchema = new Schema({ method: { type: String, required: true }, route: { type: String, required: true }, body: Mixed }, { _id: false, minimize: false });
const responseSchema = new Schema({ statusCode: { type: Number, required: true }, body: Mixed }, { _id: false, minimize: false });

/** One reported 4xx/5xx request. Deleted by TTL at `expiresAt`: 14 days after it occurred, or 3 days after completion. */
const failureSchema = new Schema({
  projectId: { type: ObjectId, required: true },
  environment: { type: String, required: true },
  eventId: { type: String, required: true },
  requestId: String,
  occurredAt: { type: Date, required: true },
  durationMs: { type: Number, required: true },
  request: { type: requestSchema, required: true },
  response: { type: responseSchema, required: true },
  completedAt: { type: Date, default: null },
  completedById: { type: ObjectId, default: null },
  expiresAt: { type: Date, required: true },
}, { collection: "api_failures", versionKey: false, minimize: false });
failureSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
failureSchema.index({ projectId: 1, occurredAt: -1, _id: -1 });
failureSchema.index({ projectId: 1, environment: 1, occurredAt: -1, _id: -1 });

/**
 * Proof that an event was accepted, kept for the 14-day intake window plus RECEIPT_GRACE_MS so a late retry
 * cannot recreate a failure that was completed and deleted. Holds IDs and expiry only — never content.
 */
const receiptSchema = new Schema({
  projectId: { type: ObjectId, required: true },
  environment: { type: String, required: true },
  eventId: { type: String, required: true },
  failureId: { type: ObjectId, required: true },
  expiresAt: { type: Date, required: true },
}, { collection: "api_failure_receipts", versionKey: false });
receiptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
receiptSchema.index({ projectId: 1, environment: 1, eventId: 1 }, { unique: true });

type Failure = mongoose.InferSchemaType<typeof failureSchema>;
type Receipt = mongoose.InferSchemaType<typeof receiptSchema>;
export const ApiFailure = (mongoose.models.ApiFailure as Model<Failure>) ?? mongoose.model<Failure>("ApiFailure", failureSchema);
export const ApiFailureReceipt = (mongoose.models.ApiFailureReceipt as Model<Receipt>) ?? mongoose.model<Receipt>("ApiFailureReceipt", receiptSchema);

/** Create both collections and their indexes. Inserts inside a transaction need the collections to exist first. */
export async function ensureApiFailureCollections() {
  await connectDb();
  for (const model of [ApiFailure, ApiFailureReceipt] as Model<unknown>[]) {
    await model.createCollection();
    await model.createIndexes();
  }
}
