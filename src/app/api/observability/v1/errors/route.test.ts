// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Types } from "mongoose";
import { startTestReplSet, type TestReplSet } from "@/server/test-utils/replset";
import { Project } from "@/server/models";
import { ApiFailure, ApiFailureReceipt, ensureApiFailureCollections } from "@/server/api-failures/models";
import { POST } from "./route";

const URL_ = "https://teamtrack.test/api/observability/v1/errors";
const newKey = () => { const key = randomBytes(32).toString("base64url"); return { key, keyHash: createHash("sha256").update(key, "utf8").digest("hex") }; };
const staging = newKey();
const rotated = newKey();
const orphan = newKey();
const doomed = newKey();
let replSet: TestReplSet;
let projectId: string;
let doomedProjectId: string;
let logs: ReturnType<typeof vi.spyOn>[] = [];

beforeAll(async () => {
  replSet = await startTestReplSet();
  await ensureApiFailureCollections();
  const project = await Project.create({ name: "Orders API", code: "ORD", startDate: new Date("2026-11-01"), deadline: new Date("2027-03-01") });
  projectId = project._id.toString();
  doomedProjectId = new Types.ObjectId().toHexString();
}, 180_000);
afterAll(async () => { await replSet?.stop(); });
beforeEach(async () => {
  vi.stubEnv("API_FAILURE_SOURCES", JSON.stringify([
    { keyHash: staging.keyHash, projectId, environment: "staging" },
    { keyHash: rotated.keyHash, projectId, environment: "staging" },
    { keyHash: orphan.keyHash, projectId: "507f1f77bcf86cd799439099", environment: "staging" },
    { keyHash: doomed.keyHash, projectId: doomedProjectId, environment: "staging" },
  ]));
  await Promise.all([ApiFailure.deleteMany({}), ApiFailureReceipt.deleteMany({})]);
  logs = (["log", "info", "warn", "error", "debug"] as const).map((level) => vi.spyOn(console, level).mockImplementation(() => {}));
});
afterEach(() => {
  // Keys and payload text must never reach app logs, whatever the outcome.
  const logged = JSON.stringify(logs.flatMap((spy) => spy.mock.calls));
  for (const secret of [staging.key, rotated.key, orphan.key, doomed.key, "UPSTREAM_UNAVAILABLE", "standard"]) expect(logged).not.toContain(secret);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const event = (overrides: Record<string, unknown> = {}) => ({
  eventId: randomUUID(),
  requestId: "req_7dd95f",
  occurredAt: new Date(Date.now() - 60_000).toISOString(),
  durationMs: 184,
  request: { method: "POST", route: "/api/orders/:id/confirm", body: { mode: "standard" } },
  response: { statusCode: 502, body: { code: "UPSTREAM_UNAVAILABLE" } },
  ...overrides,
});
type Init = { key?: string | null; headers?: Record<string, string>; body?: BodyInit };
const post = (payload: unknown, init: Init = {}) => {
  const headers = new Headers({ "content-type": "application/json", ...init.headers });
  const key = init.key === undefined ? staging.key : init.key;
  if (key !== null) headers.set("authorization", `Bearer ${key}`);
  return POST(new Request(URL_, { method: "POST", headers, body: init.body ?? JSON.stringify(payload), ...(init.body instanceof ReadableStream ? { duplex: "half" } : {}) } as RequestInit));
};
const loggedText = () => JSON.stringify(logs.flatMap((spy) => spy.mock.calls));
const expectError = async (response: Response, status: number, error: string) => {
  expect(response.status).toBe(status);
  expect(response.headers.get("cache-control")).toMatch(/no-store/);
  expect(await response.json()).toEqual({ error });
};

describe("accepted events", () => {
  it("stores a new event with 201 and answers a redelivery with 200 and the same ID", async () => {
    const e = event();
    const first = await post(e);
    expect(first.status).toBe(201);
    expect(first.headers.get("cache-control")).toMatch(/no-store/);
    const created = await first.json();
    expect(created).toEqual({ id: expect.stringMatching(/^[0-9a-f]{24}$/), duplicate: false });
    const again = await post(e, { key: rotated.key });
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ id: created.id, duplicate: true });
    const stored = await ApiFailure.findById(created.id).lean();
    expect(stored).toMatchObject({ projectId: new Types.ObjectId(projectId), environment: "staging", eventId: e.eventId });
  });

  it("accepts a UTF-8 charset parameter and identity content encoding", async () => {
    expect((await post(event(), { headers: { "content-type": "application/json; charset=UTF-8", "content-encoding": "identity" } })).status).toBe(201);
  });

  it.each(["dev", "preprod", "prod"])("accepts an explicit %s environment only with its matching key", async (environment) => {
    const source = newKey();
    vi.stubEnv("API_FAILURE_SOURCES", JSON.stringify([{ keyHash: source.keyHash, projectId, environment }]));
    const otherEnvironment = environment === "dev" ? "prod" : "dev";
    await expectError(await post(event({ environment: otherEnvironment }), { key: source.key }), 400, "invalid_event");
    await expectError(await post(event({ environment: "qa" }), { key: source.key }), 400, "invalid_event");
    expect(await ApiFailureReceipt.countDocuments()).toBe(0);

    const e = event();
    const response = await post({ ...e, environment }, { key: source.key });
    expect(response.status).toBe(201);
    const { id } = await response.json();
    expect(await ApiFailure.findById(id).lean()).toMatchObject({ environment, eventId: e.eventId });
    const retry = await post(e, { key: source.key });
    expect(retry.status).toBe(200);
    expect(await retry.json()).toEqual({ id, duplicate: true });
  });
});

describe("configuration and keys", () => {
  it("answers 503 when ingestion is not configured, before looking at the key", async () => {
    vi.stubEnv("API_FAILURE_SOURCES", "");
    await expectError(await post(event(), { key: null }), 503, "unavailable");
    vi.stubEnv("API_FAILURE_SOURCES", "[{]");
    await expectError(await post(event()), 503, "unavailable");
  });

  it("answers 401 for a missing, unknown or malformed key", async () => {
    const missing = await post(event(), { key: null });
    expect(missing.headers.get("www-authenticate")).toBe('Bearer realm="TeamTrack API failures"');
    await expectError(missing, 401, "invalid_key");
    await expectError(await post(event(), { key: newKey().key }), 401, "invalid_key");
    await expectError(await post(event(), { key: "short" }), 401, "invalid_key");
  });

  it("answers 401 when the key's project no longer exists", async () => {
    const response = await post(event(), { key: orphan.key });
    expect(response.headers.get("www-authenticate")).toBe('Bearer realm="TeamTrack API failures"');
    await expectError(response, 401, "invalid_key");
    expect(await ApiFailureReceipt.countDocuments()).toBe(0);
  });

  it("checks the key before the media type or size", async () => {
    await expectError(await post(event(), { key: null, headers: { "content-type": "text/plain" } }), 401, "invalid_key");
    await expectError(await post(event(), { key: null, headers: { "content-length": String(10 * 1024 * 1024) } }), 401, "invalid_key");
  });

  it("rejects a project ID supplied in the event", async () => {
    await expectError(await post(event({ projectId: "507f1f77bcf86cd799439011" })), 400, "invalid_event");
    expect(await ApiFailure.countDocuments()).toBe(0);
  });
});

describe("check order", () => {
  it("answers 503 when the project lookup itself fails", async () => {
    vi.spyOn(Project, "exists").mockRejectedValueOnce(new Error("server selection timed out"));
    await expectError(await post(event()), 503, "unavailable");
  });

  it("rejects an out-of-window event as invalid before checking its body size", async () => {
    const huge = { s: "x".repeat(20 * 1024) };
    await expectError(await post(event({ occurredAt: new Date(Date.now() + 10 * 60_000).toISOString(), request: { method: "POST", route: "/x", body: huge } })), 400, "invalid_event");
  });

  it("rejects an oversized event as too large before parsing it", async () => {
    await expectError(await post(null, { body: "{" + " ".repeat(64 * 1024) }), 413, "payload_too_large");
  });
});

describe("media type and encoding", () => {
  it("answers 415 for anything but UTF-8 JSON without content encoding", async () => {
    for (const headers of <Record<string, string>[]>[{ "content-type": "text/plain" }, { "content-type": "application/json-patch+json" }, { "content-type": "application/json; charset=latin1" }, { "content-type": "" }, { "content-encoding": "gzip" }, { "content-encoding": "identity, gzip" }]) {
      await expectError(await post(event(), { headers }), 415, "unsupported_media_type");
    }
  });
});

describe("size limits", () => {
  const padTo = (bytes: number) => { const json = JSON.stringify(event()); return json + " ".repeat(bytes - Buffer.byteLength(json)); };

  it("accepts an event of exactly 64 KiB and rejects one byte more", async () => {
    expect((await post(null, { body: padTo(64 * 1024) })).status).toBe(201);
    await expectError(await post(null, { body: padTo(64 * 1024 + 1) }), 413, "payload_too_large");
  });

  it("rejects an oversized declared Content-Length without reading the body", async () => {
    await expectError(await post(event(), { headers: { "content-length": String(64 * 1024 + 1) } }), 413, "payload_too_large");
  });

  it("stops reading a chunked body without Content-Length once it crosses the limit", async () => {
    let pulls = 0;
    let cancelled = false;
    const chunk = new Uint8Array(16 * 1024).fill(0x20);
    const body = new ReadableStream<Uint8Array>({
      pull(controller) { pulls += 1; controller.enqueue(chunk); },
      cancel() { cancelled = true; },
    });
    await expectError(await post(null, { body }), 413, "payload_too_large");
    expect(cancelled).toBe(true);
    expect(pulls).toBeLessThanOrEqual(6);
  });

  it("limits each body to 16 KiB of serialized UTF-8 JSON", async () => {
    const atLimit = { s: "é".repeat(8188) }; // {"s":"…"} = 8 + 2 × 8188 = 16384 bytes
    const overLimit = { s: "é".repeat(8188) + "a" };
    expect(Buffer.byteLength(JSON.stringify(atLimit))).toBe(16 * 1024);
    expect((await post(event({ request: { method: "POST", route: "/x", body: atLimit } }))).status).toBe(201);
    await expectError(await post(event({ request: { method: "POST", route: "/x", body: overLimit } })), 413, "payload_too_large");
    await expectError(await post(event({ response: { statusCode: 500, body: overLimit } })), 413, "payload_too_large");
  });
});

describe("invalid events", () => {
  it("answers 400 for invalid UTF-8, malformed JSON, an empty body and schema violations", async () => {
    const valid = new TextEncoder().encode(JSON.stringify(event()).replace("standard", "standarÿ"));
    const broken = valid.slice(); broken[broken.indexOf(0xc3) + 1] = 0x28; // "\xc3\x28" is not UTF-8
    await expectError(await post(null, { body: broken }), 400, "invalid_event");
    await expectError(await post(null, { body: "{" }), 400, "invalid_event");
    await expectError(await post(null, { body: "" }), 400, "invalid_event");
    await expectError(await post(event({ response: { statusCode: 200 } })), 400, "invalid_event");
  });

  it("accepts events up to 5 minutes ahead and rejects them beyond that or 14 days old", async () => {
    const at = (ms: number) => new Date(Date.now() + ms).toISOString();
    expect((await post(event({ occurredAt: at(4 * 60_000) }))).status).toBe(201);
    await expectError(await post(event({ occurredAt: at(6 * 60_000) })), 400, "invalid_event");
    await expectError(await post(event({ occurredAt: at(-14 * 24 * 3600_000 - 60_000) })), 400, "invalid_event");
    expect(await ApiFailure.countDocuments()).toBe(1);
  });
});

describe("deeply nested bodies", () => {
  const nested = (depth: number) => JSON.parse("[".repeat(depth) + "]".repeat(depth));
  it("stores a body at the depth limit and answers 400, not 5xx, beyond it", async () => {
    expect((await post(event({ request: { method: "POST", route: "/x", body: nested(64) } }))).status).toBe(201);
    await expectError(await post(event({ request: { method: "POST", route: "/x", body: nested(65) } })), 400, "invalid_event");
    await expectError(await post(event({ response: { statusCode: 500, body: nested(3000) } })), 400, "invalid_event");
    await expectError(await post(null, { body: JSON.stringify(event()).replace('{"mode":"standard"}', "[".repeat(20_000) + "]".repeat(20_000)) }), 400, "invalid_event");
  });
});

describe("a project deleted during ingestion", () => {
  const createDoomed = () => Project.create({ _id: doomedProjectId, name: "Doomed", code: "DOOM", startDate: new Date("2026-11-01"), deadline: new Date("2027-03-01") });
  const deleteDuringInsert = () => {
    const original = ApiFailureReceipt.create.bind(ApiFailureReceipt);
    vi.spyOn(ApiFailureReceipt, "create").mockImplementationOnce((async (...args: Parameters<typeof original>) => {
      await Project.collection.deleteOne({ _id: new Types.ObjectId(doomedProjectId) }); // outside the ingest transaction
      return original(...args);
    }) as typeof original);
  };

  it("removes the just-stored failure and receipt and answers 401", async () => {
    await createDoomed();
    deleteDuringInsert();
    await expectError(await post(event(), { key: doomed.key }), 401, "invalid_key");
    expect(await ApiFailure.countDocuments({ projectId: new Types.ObjectId(doomedProjectId) })).toBe(0);
    expect(await ApiFailureReceipt.countDocuments({ projectId: new Types.ObjectId(doomedProjectId) })).toBe(0);
  });

  it("still answers 401 and logs without payload when that cleanup fails", async () => {
    await createDoomed();
    deleteDuringInsert();
    vi.spyOn(ApiFailure, "deleteOne").mockRejectedValueOnce(new Error("socket closed near UPSTREAM_UNAVAILABLE"));
    await expectError(await post(event(), { key: doomed.key }), 401, "invalid_key");
    expect(loggedText()).toContain("could not discard event");
    await ApiFailure.deleteMany({ projectId: new Types.ObjectId(doomedProjectId) });
    await ApiFailureReceipt.deleteMany({ projectId: new Types.ObjectId(doomedProjectId) });
  });

  it("keeps another project's report of the same event when one project disappears", async () => {
    await createDoomed();
    const shared = event();
    expect((await post(shared)).status).toBe(201);
    deleteDuringInsert();
    await expectError(await post(shared, { key: doomed.key }), 401, "invalid_key");
    expect(await ApiFailure.countDocuments({ projectId: new Types.ObjectId(projectId), eventId: shared.eventId })).toBe(1);
    expect(await ApiFailureReceipt.countDocuments({ projectId: new Types.ObjectId(projectId), eventId: shared.eventId })).toBe(1);
  });

  it("answers 401, not 200, to a redelivery that races the project's deletion", async () => {
    await createDoomed();
    const e = event();
    expect((await post(e, { key: doomed.key })).status).toBe(201);
    const original = ApiFailureReceipt.findOne.bind(ApiFailureReceipt);
    vi.spyOn(ApiFailureReceipt, "findOne").mockImplementationOnce(((...args: Parameters<typeof original>) => {
      const query = original(...args);
      return Object.assign(query, { lean: async () => { await Project.collection.deleteOne({ _id: new Types.ObjectId(doomedProjectId) }); return query.clone().lean(); } });
    }) as typeof original);
    await expectError(await post(e, { key: doomed.key }), 401, "invalid_key");
    expect(await ApiFailure.countDocuments({ projectId: new Types.ObjectId(doomedProjectId) })).toBe(0);
    expect(await ApiFailureReceipt.countDocuments({ projectId: new Types.ObjectId(doomedProjectId) })).toBe(0);
  });

  it("logs that the project check failed, not that storage failed, when the recheck errors", async () => {
    const original = Project.exists.bind(Project);
    vi.spyOn(Project, "exists").mockImplementationOnce(original).mockRejectedValueOnce(new Error("server selection timed out"));
    await expectError(await post(event()), 503, "unavailable");
    expect(await ApiFailure.countDocuments()).toBe(1);
    expect(loggedText()).toContain("could not confirm the project of stored event");
    expect(loggedText()).not.toContain("could not store event");
  });
});

describe("unexpected failures", () => {
  it("answers 503 with a generic body and logs no key or payload when storage fails", async () => {
    vi.spyOn(ApiFailureReceipt, "create").mockRejectedValueOnce(new Error("connection reset while writing UPSTREAM_UNAVAILABLE"));
    await expectError(await post(event()), 503, "unavailable");
    expect(logs.some((spy) => spy.mock.calls.length > 0)).toBe(true);
  });
});
