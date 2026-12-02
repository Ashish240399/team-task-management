import "server-only";
import { Types } from "mongoose";
import { isWithinIntakeWindow, OPEN_TTL_MS, type ApiFailureEvent } from "@/lib/api-failures";
import { withMutationTransaction } from "@/server/planning-transaction";
import { ApiFailure, ApiFailureReceipt, ensureApiFailureCollections } from "./models";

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
      await ApiFailureReceipt.create({ projectId, environment, eventId, failureId, expiresAt });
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
