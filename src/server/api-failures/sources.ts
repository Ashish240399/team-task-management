import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { ENVIRONMENT_PATTERN } from "@/lib/api-failures";
import type { FailureScope } from "./store";

/** Ingestion is disabled or misconfigured; the route answers 503 without revealing which. */
export class FailureSourcesUnavailableError extends Error {
  constructor() { super("API failure ingestion is not configured."); }
}

const sourcesSchema = z.array(z.strictObject({
  keyHash: z.string().regex(/^[0-9a-f]{64}$/),
  projectId: z.string().regex(/^[0-9a-f]{24}$/),
  environment: z.string().regex(ENVIRONMENT_PATTERN),
})).min(1);

// The guide generates 32 random bytes as base64url, which is always 43 characters.
const BEARER = /^Bearer ([A-Za-z0-9_-]{43})$/i;

let cached: { raw: string; byDigest: Map<string, FailureScope> } | null = null;

function sourcesFor(raw: string | undefined): Map<string, FailureScope> {
  if (!raw?.trim()) throw new FailureSourcesUnavailableError();
  if (cached?.raw === raw) return cached.byDigest;
  let parsed: z.infer<typeof sourcesSchema>;
  try { parsed = sourcesSchema.parse(JSON.parse(raw)); } catch { throw new FailureSourcesUnavailableError(); }
  const byDigest = new Map<string, FailureScope>();
  for (const { keyHash, projectId, environment } of parsed) {
    if (byDigest.has(keyHash)) throw new FailureSourcesUnavailableError();
    byDigest.set(keyHash, { projectId, environment });
  }
  cached = { raw, byDigest };
  return byDigest;
}

/**
 * Resolve `Authorization: Bearer <key>` to the project and environment configured for the key's SHA-256
 * digest in API_FAILURE_SOURCES. Returns null for a missing, malformed or unknown key; throws
 * FailureSourcesUnavailableError when the configuration is absent or invalid.
 */
export function resolveFailureSource(authorization: string | null, raw = process.env.API_FAILURE_SOURCES): FailureScope | null {
  const byDigest = sourcesFor(raw);
  const key = authorization?.match(BEARER)?.[1];
  if (!key) return null;
  return byDigest.get(createHash("sha256").update(key, "utf8").digest("hex")) ?? null;
}

/** Existing failures stay readable even if reporting is disabled or misconfigured. */
export function configuredFailureEnvironments(projectId: string): string[] {
  try {
    return Array.from(sourcesFor(process.env.API_FAILURE_SOURCES).values())
      .filter((scope) => scope.projectId === projectId)
      .map((scope) => scope.environment);
  } catch (error) {
    if (error instanceof FailureSourcesUnavailableError) return [];
    throw error;
  }
}
