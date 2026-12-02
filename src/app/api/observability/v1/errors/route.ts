import { apiFailureEventSchema, BODY_MAX_BYTES, EVENT_MAX_BYTES, isWithinIntakeWindow, type ApiFailureEvent } from "@/lib/api-failures";
import { connectDb } from "@/server/db";
import { Project } from "@/server/models";
import { FailureSourcesUnavailableError, resolveFailureSource } from "@/server/api-failures/sources";
import { ApiFailureOutsideWindowError, discardApiFailure, recordApiFailure } from "@/server/api-failures/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Contract: docs/api-error-reporting.md §2. Never log the key, the payload or raw errors here.
const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const reply = (status: number, body: object) => Response.json(body, { status, headers });
const fail = {
  invalidEvent: () => reply(400, { error: "invalid_event" }),
  invalidKey: () => Response.json({ error: "invalid_key" }, { status: 401, headers: { ...headers, "WWW-Authenticate": 'Bearer realm="TeamTrack API failures"' } }),
  tooLarge: () => reply(413, { error: "payload_too_large" }),
  mediaType: () => reply(415, { error: "unsupported_media_type" }),
  unavailable: () => reply(503, { error: "unavailable" }),
};

class TooLarge extends Error {}

const JSON_MEDIA_TYPE = /^application\/json\s*(?:;\s*charset\s*=\s*"?utf-8"?\s*)?$/i;
const isJsonUtf8 = (request: Request) => {
  const encoding = request.headers.get("content-encoding")?.trim().toLowerCase();
  return JSON_MEDIA_TYPE.test(request.headers.get("content-type") ?? "") && (!encoding || encoding === "identity");
};

/** Read at most `limit` bytes, cancelling the stream as soon as it crosses the limit. */
async function readBounded(request: Request, limit: number): Promise<Uint8Array> {
  const length = request.headers.get("content-length");
  if (length !== null && /^\d+$/.test(length) && Number(length) > limit) throw new TooLarge();
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) { await reader.cancel(); throw new TooLarge(); }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

function parseEvent(bytes: Uint8Array): ApiFailureEvent | null {
  try {
    const parsed = apiFailureEventSchema.safeParse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

const bodyTooLarge = (body: unknown) => body !== undefined && Buffer.byteLength(JSON.stringify(body), "utf8") > BODY_MAX_BYTES;

export async function POST(request: Request) {
  let scope;
  try {
    scope = resolveFailureSource(request.headers.get("authorization"));
  } catch (error) {
    if (error instanceof FailureSourcesUnavailableError) return fail.unavailable();
    throw error;
  }
  if (!scope) return fail.invalidKey();
  try {
    await connectDb();
    if (!(await Project.exists({ _id: scope.projectId }))) return fail.invalidKey();
  } catch {
    console.error("API failure ingestion: project lookup failed");
    return fail.unavailable();
  }
  if (!isJsonUtf8(request)) return fail.mediaType();

  let bytes: Uint8Array;
  try {
    bytes = await readBounded(request, EVENT_MAX_BYTES);
  } catch (error) {
    if (error instanceof TooLarge) return fail.tooLarge();
    return fail.invalidEvent();
  }
  const event = parseEvent(bytes);
  const now = new Date();
  if (!event || !isWithinIntakeWindow(new Date(event.occurredAt), now)) return fail.invalidEvent();
  if (event.environment !== undefined && event.environment !== scope.environment) return fail.invalidEvent();
  if (bodyTooLarge(event.request.body) || bodyTooLarge(event.response.body)) return fail.tooLarge();

  let stored: { id: string; duplicate: boolean };
  try {
    stored = await recordApiFailure(scope, event, now);
  } catch (error) {
    if (error instanceof ApiFailureOutsideWindowError) return fail.invalidEvent();
    console.error(`API failure ingestion: could not store event ${event.eventId}`);
    return fail.unavailable();
  }
  // The project may have been deleted while the event was stored; its post-commit purge may already have run.
  let projectStillExists: boolean;
  try {
    projectStillExists = !!(await Project.exists({ _id: scope.projectId }));
  } catch {
    console.error(`API failure ingestion: could not confirm the project of stored event ${event.eventId}`);
    return fail.unavailable();
  }
  if (!projectStillExists) {
    await discardApiFailure(scope, event.eventId).catch(() => {
      console.error(`API failure ingestion: could not discard event ${event.eventId} of a deleted project; TTL will remove it`);
    });
    return fail.invalidKey();
  }
  return reply(stored.duplicate ? 200 : 201, { id: stored.id, duplicate: stored.duplicate });
}
