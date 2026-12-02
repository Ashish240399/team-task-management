// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { createHash, randomBytes } from "node:crypto";
import { FailureSourcesUnavailableError, resolveFailureSource } from "./sources";

/** Same commands as docs/api-error-reporting.md §1. */
const newKey = () => {
  const key = randomBytes(32).toString("base64url");
  return { key, keyHash: createHash("sha256").update(key, "utf8").digest("hex") };
};
const projectId = "507f1f77bcf86cd799439011";
const staging = newKey();
const production = newKey();
const rotated = newKey();
const config = JSON.stringify([
  { keyHash: staging.keyHash, projectId, environment: "staging" },
  { keyHash: production.keyHash, projectId, environment: "production" },
  { keyHash: rotated.keyHash, projectId, environment: "staging" },
]);
const resolve = (authorization: string | null, raw: string | undefined = config) => resolveFailureSource(authorization, raw);

describe("resolveFailureSource with valid configuration", () => {
  it("maps a bearer key to its configured project and environment", () => {
    expect(resolve(`Bearer ${staging.key}`)).toEqual({ projectId, environment: "staging" });
    expect(resolve(`Bearer ${production.key}`)).toEqual({ projectId, environment: "production" });
  });

  it("accepts both keys while a scope is being rotated", () => {
    expect(resolve(`Bearer ${rotated.key}`)).toEqual(resolve(`Bearer ${staging.key}`));
  });

  it("accepts the auth scheme in any letter case", () => {
    expect(resolve(`bearer ${staging.key}`)).toEqual({ projectId, environment: "staging" });
  });

  it("returns null for a missing, malformed or unknown key (header values arrive trimmed)", () => {
    for (const header of [null, "", staging.key, `Basic ${staging.key}`, `Bearer  ${staging.key}`, `Bearer ${staging.key}x`, `Bearer ${staging.key.slice(1)}`, `Bearer ${staging.keyHash}`, `Bearer ${newKey().key}`]) {
      expect(resolve(header), String(header)).toBeNull();
    }
  });

  it("matches on the digest of the exact key string", () => {
    const flipped = staging.key.slice(0, -1) + (staging.key.endsWith("A") ? "B" : "A");
    expect(resolve(`Bearer ${flipped}`)).toBeNull();
  });
});

describe("resolveFailureSource with unusable configuration", () => {
  const entry = (overrides: Record<string, unknown> = {}) => ({ keyHash: staging.keyHash, projectId, environment: "staging", ...overrides });
  const unavailable = (raw: string | undefined) => expect(() => resolveFailureSource(`Bearer ${staging.key}`, raw), String(raw)).toThrow(FailureSourcesUnavailableError);

  it("treats absent, blank or empty configuration as ingestion disabled", () => {
    unavailable(undefined);
    unavailable("");
    unavailable("   ");
    unavailable("[]");
  });

  it("rejects configuration that is not a JSON array of strict entries", () => {
    unavailable("not json");
    unavailable(JSON.stringify(entry()));
    unavailable(JSON.stringify([entry({ extra: true })]));
    unavailable(JSON.stringify([entry(), "x"]));
  });

  it("rejects badly formed digests, project IDs and environments", () => {
    for (const bad of [
      { keyHash: staging.keyHash.toUpperCase() }, { keyHash: staging.keyHash.slice(1) }, { keyHash: `${staging.keyHash.slice(1)}g` },
      { projectId: projectId.toUpperCase() }, { projectId: projectId.slice(1) },
      { environment: "Staging" }, { environment: "-staging" }, { environment: "" }, { environment: "a".repeat(33) }, { environment: "pre_prod" },
    ]) unavailable(JSON.stringify([entry(bad)]));
    expect(resolve(`Bearer ${staging.key}`, JSON.stringify([entry({ environment: "a".repeat(32) })]))).toEqual({ projectId, environment: "a".repeat(32) });
    expect(resolve(`Bearer ${staging.key}`, JSON.stringify([entry({ environment: "9-to-5" })]))).toEqual({ projectId, environment: "9-to-5" });
  });

  it("rejects duplicate digests even when they name the same scope", () => {
    unavailable(JSON.stringify([entry(), entry()]));
    unavailable(JSON.stringify([entry(), entry({ environment: "production" })]));
  });
});
