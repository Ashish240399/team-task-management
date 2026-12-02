import "server-only";
import { Types } from "mongoose";
import { COMPLETED_TTL_MS, isWithinIntakeWindow, OPEN_TTL_MS, RECEIPT_GRACE_MS, type ApiFailureEvent, type FailureDetail, type FailureList, type FailureStatus, type FailureSummary, type JsonBody } from "@/lib/api-failures";
import { connectDb } from "@/server/db";
import { withMutationTransaction } from "@/server/planning-transaction";
import { ApiFailure, ApiFailureReceipt, ensureApiFailureCollections } from "./models";
import { configuredFailureEnvironments } from "./sources";

/** Which project and environment a reporting key writes to. */
export type FailureScope = { projectId: string; environment: string };

export class ApiFailureOutsideWindowError extends Error {
  constructor() { super("The event is outside TeamTrack's intake window."); }
}

let collectionsReady: Promise<void> | null = null;
function ready() {
  collectionsReady ??= ensureApiFailureCollections().catch((error) => { collectionsReady = null; throw error; });
  return collectionsReady;
}

const isDuplicateKey = (error: unknown) => (error as { code?: unknown } | null)?.code === 11000;

/**
 * Store one failure, or return the original record ID when this project/environment already accepted
 * the event ID. The receipt and failure are written in one transaction; the receipt's unique index is
 * the deduplication point, so concurrent deliveries and retries after the failure expired never add rows.
 */
export async function recordApiFailure(scope: FailureScope, event: ApiFailureEvent, now = new Date()): Promise<{ id: string; duplicate: boolean }> {
  const occurredAt = new Date(event.occurredAt);
  if (!isWithinIntakeWindow(occurredAt, now)) throw new ApiFailureOutsideWindowError();
  await ready();
  const projectId = new Types.ObjectId(scope.projectId);
  const { environment } = scope;
  const { eventId } = event;
  const expiresAt = new Date(occurredAt.getTime() + OPEN_TTL_MS);
  const failureId = new Types.ObjectId();
  try {
    await withMutationTransaction(async () => {
      await ApiFailureReceipt.create({ projectId, environment, eventId, failureId, expiresAt: new Date(expiresAt.getTime() + RECEIPT_GRACE_MS) });
      await ApiFailure.create({
        _id: failureId, projectId, environment, eventId, requestId: event.requestId, occurredAt, durationMs: event.durationMs,
        request: event.request, response: event.response, completedAt: null, completedById: null, expiresAt,
      });
    });
    return { id: failureId.toString(), duplicate: false };
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    const receipt = await ApiFailureReceipt.findOne({ projectId, environment, eventId }, { failureId: 1 }).lean();
    if (!receipt) throw error;
    return { id: receipt.failureId.toString(), duplicate: true };
  }
}

export const FAILURE_PAGE_SIZE = 25;

export class InvalidFailureCursorError extends Error {
  constructor() { super("Invalid page cursor."); }
}

const OBJECT_ID = /^[0-9a-f]{24}$/;
const encodeCursor = (occurredAt: Date, id: Types.ObjectId) => Buffer.from(JSON.stringify([occurredAt.toISOString(), id.toHexString()])).toString("base64url");
function decodeCursor(cursor: string): { occurredAt: Date; id: Types.ObjectId } {
  if (cursor.length > 128 || !/^[A-Za-z0-9_-]+$/.test(cursor)) throw new InvalidFailureCursorError();
  let value: unknown;
  try { value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")); } catch { throw new InvalidFailureCursorError(); }
  if (!Array.isArray(value) || value.length !== 2 || typeof value[0] !== "string" || typeof value[1] !== "string") throw new InvalidFailureCursorError();
  const [iso, id] = value as [string, string];
  const occurredAt = new Date(iso);
  if (Number.isNaN(occurredAt.getTime()) || occurredAt.toISOString() !== iso || !OBJECT_ID.test(id)) throw new InvalidFailureCursorError();
  return { occurredAt, id: new Types.ObjectId(id) };
}

type StoredFailure = {
  _id: Types.ObjectId; environment: string; occurredAt: Date; durationMs: number; completedAt: Date | null; expiresAt: Date; requestId?: string;
  request: { method: string; route: string; body?: JsonBody }; response: { statusCode: number; body?: JsonBody };
};

// Early QA reports keep their stored scope for deduplication and appear in the dev view.
const displayEnvironment = (environment: string) => environment === "qa" ? "dev" : environment;

const summary = (f: StoredFailure): FailureSummary => ({
  id: f._id.toHexString(), environment: displayEnvironment(f.environment), occurredAt: f.occurredAt.toISOString(), durationMs: f.durationMs,
  method: f.request.method, route: f.request.route, statusCode: f.response.statusCode,
  completedAt: f.completedAt ? f.completedAt.toISOString() : null, expiresAt: f.expiresAt.toISOString(),
});

/** Visible failures of one project, newest first. Reads never rely on the TTL monitor having run. */
export async function listApiFailures(projectId: string, options: { environment?: string; status?: FailureStatus; cursor?: string | null }, now = new Date()): Promise<FailureList> {
  const after = options.cursor ? decodeCursor(options.cursor) : null;
  await connectDb();
  const visible = { projectId: new Types.ObjectId(projectId), expiresAt: { $gt: now } };
  const environment = options.environment === "dev" ? { $in: ["dev", "qa"] } : options.environment;
  const filter: Record<string, unknown> = {
    ...visible,
    completedAt: options.status === "completed" ? { $type: "date" } : null,
    ...(environment ? { environment } : {}),
    ...(after ? { $or: [{ occurredAt: { $lt: after.occurredAt } }, { occurredAt: after.occurredAt, _id: { $lt: after.id } }] } : {}),
  };
  const [rows, environments] = await Promise.all([
    ApiFailure.find(filter, { "request.body": 0, "response.body": 0, requestId: 0, eventId: 0 }).sort({ occurredAt: -1, _id: -1 }).limit(FAILURE_PAGE_SIZE + 1).lean<StoredFailure[]>(),
    ApiFailure.distinct("environment", visible),
  ]);
  const page = rows.slice(0, FAILURE_PAGE_SIZE);
  const last = page.at(-1);
  return {
    items: page.map(summary),
    environments: [...new Set([...environments, ...configuredFailureEnvironments(projectId)].map(displayEnvironment))].sort(),
    nextCursor: rows.length > FAILURE_PAGE_SIZE && last ? encodeCursor(last.occurredAt, last._id) : null,
  };
}

/** One visible failure of the project, or null when it is missing, expired, malformed or belongs elsewhere. */
export async function getApiFailure(projectId: string, failureId: string, now = new Date()): Promise<FailureDetail | null> {
  if (!OBJECT_ID.test(failureId)) return null;
  await connectDb();
  const f = await ApiFailure.findOne({ _id: new Types.ObjectId(failureId), projectId: new Types.ObjectId(projectId), expiresAt: { $gt: now } }).lean<StoredFailure>();
  if (!f) return null;
  return {
    ...summary(f),
    ...(f.requestId !== undefined && f.requestId !== null ? { requestId: f.requestId } : {}),
    ...("body" in f.request ? { requestBody: f.request.body } : {}),
    ...("body" in f.response ? { responseBody: f.response.body } : {}),
  };
}

/**
 * Mark a visible failure completed. The first completion wins: it sets completedAt, completedById and
 * expiresAt = now + 3 days in one atomic update; later calls return that first result unchanged. The
 * delivery receipt keeps its own 14-day expiry. Returns null for a missing, expired or cross-project failure.
 */
export async function completeApiFailure(projectId: string, failureId: string, actorId: string, now = new Date()): Promise<{ completedAt: string; expiresAt: string } | null> {
  if (!OBJECT_ID.test(failureId)) return null;
  await connectDb();
  const visible = { _id: new Types.ObjectId(failureId), projectId: new Types.ObjectId(projectId), expiresAt: { $gt: now } };
  const updated = await ApiFailure.findOneAndUpdate(
    { ...visible, completedAt: null },
    { $set: { completedAt: now, completedById: new Types.ObjectId(actorId), expiresAt: new Date(now.getTime() + COMPLETED_TTL_MS) } },
    { new: true, projection: { completedAt: 1, expiresAt: 1 } },
  ).lean<{ completedAt: Date; expiresAt: Date }>();
  const result = updated ?? await ApiFailure.findOne({ ...visible, completedAt: { $type: "date" } }, { completedAt: 1, expiresAt: 1 }).lean<{ completedAt: Date; expiresAt: Date }>();
  return result ? { completedAt: result.completedAt.toISOString(), expiresAt: result.expiresAt.toISOString() } : null;
}

/**
 * Delete every failure and receipt of a deleted project. Runs after the deletion commits; if it fails,
 * the records are already unreachable (no project) and their TTL indexes remove them within 14 days.
 */
export async function purgeProjectApiFailures(projectId: string): Promise<void> {
  try {
    await connectDb();
    const filter = { projectId: new Types.ObjectId(projectId) };
    await ApiFailure.deleteMany(filter);
    await ApiFailureReceipt.deleteMany(filter);
  } catch {
    console.error(`API failures: could not purge records of deleted project ${projectId}; TTL will remove them`);
  }
}

/** Remove one event's failure and receipt, e.g. when its project was deleted while it was being stored. */
export async function discardApiFailure(scope: FailureScope, eventId: string): Promise<void> {
  const filter = { projectId: new Types.ObjectId(scope.projectId), environment: scope.environment, eventId };
  await ApiFailure.deleteOne(filter);
  await ApiFailureReceipt.deleteOne(filter);
}

/**
 * Permanently delete one visible failure (admins only, checked by the caller). The delivery receipt is kept
 * until its own expiry, so a retried delivery answers with the original ID instead of recreating the failure.
 */
export async function deleteApiFailure(projectId: string, failureId: string, now = new Date()): Promise<boolean> {
  if (!OBJECT_ID.test(failureId)) return false;
  await connectDb();
  const result = await ApiFailure.deleteOne({ _id: new Types.ObjectId(failureId), projectId: new Types.ObjectId(projectId), expiresAt: { $gt: now } });
  return result.deletedCount === 1;
}
