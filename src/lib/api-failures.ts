import { z } from "zod";
import { canDevelop, isAdmin } from "@/lib/domain/permissions";

/** Open failures, and every delivery receipt, live this long after `occurredAt`. */
export const OPEN_TTL_MS = 14 * 24 * 60 * 60 * 1000;
/**
 * Receipts outlive the intake window by this much, so the TTL sweep cannot remove one while a delivery
 * that passed the window check just before the 14-day deadline is still being stored.
 */
export const RECEIPT_GRACE_MS = 60 * 60 * 1000;
/** A completed failure lives this long after its first completion, even past its original deadline. */
export const COMPLETED_TTL_MS = 3 * 24 * 60 * 60 * 1000;
/** How far ahead of the server clock an event's `occurredAt` may be. */
export const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
/** Environments producers can explicitly declare on new reports. */
export const API_FAILURE_ENVIRONMENTS = ["dev", "preprod", "prod"] as const;
/** Also allow existing source and list filters for environments used before these names. */
export const ENVIRONMENT_PATTERN = /^[a-z0-9][a-z0-9-]{0,31}$/;
/** Largest accepted event, as UTF-8 bytes on the wire. */
export const EVENT_MAX_BYTES = 64 * 1024;
/** Largest accepted request or response body, as serialized UTF-8 JSON. */
export const BODY_MAX_BYTES = 16 * 1024;

/** True while TeamTrack still accepts an event that occurred at `occurredAt` (docs/api-error-reporting.md §2). */
export function isWithinIntakeWindow(occurredAt: Date, now: Date): boolean {
  const t = occurredAt.getTime();
  return t > now.getTime() - OPEN_TTL_MS && t <= now.getTime() + MAX_FUTURE_SKEW_MS;
}

// Compared after lowercasing and removing everything but letters and digits.
const DENIED_KEYS = new Set(["authorization", "cookie", "setcookie", "password", "passwd", "token", "accesstoken", "refreshtoken", "apikey", "clientsecret", "secret", "cardnumber", "cvv"]);
// `_bsontype` makes the BSON serializer treat an object as a BSON type; NUL cannot appear in a BSON key.
const RESERVED_KEYS = new Set(["__proto__", "constructor", "prototype", "_bsontype"]);

function isAllowedKey(key: string) {
  if (RESERVED_KEYS.has(key) || key.startsWith("$") || key.includes(".") || key.includes("\u0000")) return false;
  return !DENIED_KEYS.has(key.toLowerCase().replace(/[^a-z0-9]/g, ""));
}

/**
 * Deepest accepted body, counting each object or array as one level. MongoDB refuses documents nested
 * much deeper, and a permanent rejection must be a 400, not a retried storage failure.
 */
export const BODY_MAX_DEPTH = 64;

/** Walks iteratively: a 64 KiB event can nest tens of thousands of levels deep. */
function isSafeBody(value: unknown): boolean {
  if (value !== null && typeof value !== "object") return false;
  const pending: [unknown, number][] = [[value, 1]];
  while (pending.length) {
    const [next, depth] = pending.pop()!;
    // Lone surrogates are valid JSON escapes but would be stored as U+FFFD, silently changing the data.
    if (typeof next === "string") { if (!next.isWellFormed()) return false; continue; }
    if (next === null || typeof next !== "object") continue;
    if (depth > BODY_MAX_DEPTH) return false;
    if (Array.isArray(next)) { for (const item of next) pending.push([item, depth + 1]); continue; }
    for (const [key, child] of Object.entries(next)) {
      if (!isAllowedKey(key) || !key.isWellFormed()) return false;
      pending.push([child, depth + 1]);
    }
  }
  return true;
}

export type JsonBody = Record<string, unknown> | unknown[] | null;
const body = z.custom<JsonBody>(isSafeBody, { message: "Body must be a redacted JSON object, array or null." }).optional();

const UTC_MILLIS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const occurredAt = z.string().refine((value) => {
  if (!UTC_MILLIS.test(value)) return false;
  const date = new Date(value);
  return !Number.isNaN(date.getTime()) && date.toISOString() === value;
}, "occurredAt must be a UTC instant in YYYY-MM-DDTHH:mm:ss.sssZ form.");

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
// One leading slash, then printable ASCII without `?`, `#` or `\` (space and controls are outside !-~).
const ROUTE = /^\/(?!\/)[!-~]*$/;

export const apiFailureEventSchema = z.strictObject({
  eventId: z.string().regex(UUID_V4).transform((id) => id.toLowerCase()),
  environment: z.enum(API_FAILURE_ENVIRONMENTS).optional(),
  requestId: z.string().regex(/^[A-Za-z0-9._:-]{1,128}$/).optional(),
  occurredAt,
  durationMs: z.number().int().nonnegative().transform((ms) => ms + 0), // -0 + 0 is 0
  request: z.strictObject({
    method: z.string().regex(/^[A-Z]{1,16}$/),
    route: z.string().max(256).regex(ROUTE).refine((route) => !/[?#\\]/.test(route)),
    body,
  }),
  response: z.strictObject({
    statusCode: z.number().int().min(400).max(599),
    body,
  }),
});

export type ApiFailureEvent = z.infer<typeof apiFailureEventSchema>;

/** Admins, and developers assigned to the project, may read and complete its failures. */
export function canViewApiFailures(user: { id: string; roles: readonly string[] }, memberIds: readonly string[]): boolean {
  return isAdmin(user) || (canDevelop(user) && memberIds.includes(user.id));
}

export type FailureStatus = "open" | "completed";

/** One list row. Dates are ISO strings; bodies are only in FailureDetail. */
export type FailureSummary = {
  id: string;
  environment: string;
  occurredAt: string;
  durationMs: number;
  method: string;
  route: string;
  statusCode: number;
  completedAt: string | null;
  expiresAt: string;
};

/** An absent `requestBody`/`responseBody` key means the producer omitted it; `null` is a JSON null. */
export type FailureDetail = FailureSummary & { requestId?: string; requestBody?: JsonBody; responseBody?: JsonBody };

export type FailureList = { items: FailureSummary[]; environments: string[]; nextCursor: string | null };
