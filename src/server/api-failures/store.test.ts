// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { randomUUID } from "node:crypto";
import { Types } from "mongoose";
import { apiFailureEventSchema, COMPLETED_TTL_MS, OPEN_TTL_MS, RECEIPT_GRACE_MS, type ApiFailureEvent } from "@/lib/api-failures";
import { startTestReplSet, type TestReplSet } from "@/server/test-utils/replset";
import { ApiFailure, ApiFailureReceipt, ensureApiFailureCollections } from "./models";
import { ApiFailureOutsideWindowError, completeApiFailure, deleteApiFailure, discardApiFailure, purgeProjectApiFailures, getApiFailure, InvalidFailureCursorError, listApiFailures, recordApiFailure, type FailureScope } from "./store";

let replSet: TestReplSet;
beforeAll(async () => { replSet = await startTestReplSet(); await ensureApiFailureCollections(); }, 180_000);
afterAll(async () => { await replSet?.stop(); });
beforeEach(async () => {
  vi.restoreAllMocks();
  await Promise.all([ApiFailure.deleteMany({}), ApiFailureReceipt.deleteMany({})]);
});

const scope: FailureScope = { projectId: "507f1f77bcf86cd799439011", environment: "staging" };
const now = new Date("2026-12-02T10:45:00.000Z");
const event = (overrides: Record<string, unknown> = {}): ApiFailureEvent => apiFailureEventSchema.parse({
  eventId: randomUUID(),
  requestId: "req_7dd95f",
  occurredAt: "2026-12-02T10:40:12.345Z",
  durationMs: 184,
  request: { method: "POST", route: "/api/orders/:id/confirm", body: { mode: "standard" } },
  response: { statusCode: 502, body: { code: "UPSTREAM_UNAVAILABLE" } },
  ...overrides,
});
const raw = (collection: "api_failures" | "api_failure_receipts") => ApiFailure.db.collection(collection);

it("creates the TTL, deduplication and list indexes on both collections", async () => {
  const failures = await raw("api_failures").indexes();
  const receipts = await raw("api_failure_receipts").indexes();
  const find = (list: typeof failures, key: Record<string, number>) => list.find((i) => JSON.stringify(i.key) === JSON.stringify(key));
  expect(find(failures, { expiresAt: 1 })?.expireAfterSeconds).toBe(0);
  expect(find(receipts, { expiresAt: 1 })?.expireAfterSeconds).toBe(0);
  expect(find(receipts, { projectId: 1, environment: 1, eventId: 1 })?.unique).toBe(true);
  expect(find(failures, { projectId: 1, occurredAt: -1, _id: -1 })).toBeDefined();
  expect(find(failures, { projectId: 1, environment: 1, occurredAt: -1, _id: -1 })).toBeDefined();
});

it("stores an open failure that expires 14 days after it occurred, plus a content-free receipt", async () => {
  const e = event({ request: { method: "GET", route: "/api/orders" }, response: { statusCode: 404, body: null } });
  const result = await recordApiFailure(scope, e, now);
  expect(result.duplicate).toBe(false);
  const occurred = new Date(e.occurredAt);
  const failure = await raw("api_failures").findOne({ _id: new Types.ObjectId(result.id) });
  expect(failure).toMatchObject({
    projectId: new Types.ObjectId(scope.projectId), environment: "staging", eventId: e.eventId, requestId: "req_7dd95f",
    occurredAt: occurred, durationMs: 184, completedAt: null, completedById: null,
    expiresAt: new Date(occurred.getTime() + OPEN_TTL_MS),
    request: { method: "GET", route: "/api/orders" }, response: { statusCode: 404, body: null },
  });
  expect("body" in failure!.request).toBe(false);
  const receipts = await raw("api_failure_receipts").find().toArray();
  expect(receipts).toHaveLength(1);
  const { _id, ...receipt } = receipts[0];
  expect(_id).toBeDefined();
  // The receipt outlives the 14-day intake window by RECEIPT_GRACE_MS so the TTL sweep cannot remove it mid-delivery.
  expect(RECEIPT_GRACE_MS).toBe(60 * 60 * 1000);
  expect(receipt).toEqual({ projectId: new Types.ObjectId(scope.projectId), environment: "staging", eventId: e.eventId, failureId: new Types.ObjectId(result.id), expiresAt: new Date(occurred.getTime() + OPEN_TTL_MS + RECEIPT_GRACE_MS) });
});

it("keeps empty objects and arrays in bodies", async () => {
  const { id } = await recordApiFailure(scope, event({ request: { method: "POST", route: "/x", body: {} }, response: { statusCode: 500, body: [] } }), now);
  const failure = await raw("api_failures").findOne({ _id: new Types.ObjectId(id) });
  expect(failure!.request.body).toEqual({});
  expect(failure!.response.body).toEqual([]);
});

it("stores every body the schema accepts, including unusual but legal keys", async () => {
  const body = JSON.parse('{"":1,"_id":2,"a$":3,"_bsonType":4,"ключ":5,"emoji 🙂":[{"id":"x"}],"__v":6}');
  const { id } = await recordApiFailure(scope, event({ request: { method: "POST", route: "/x", body } }), now);
  expect((await raw("api_failures").findOne({ _id: new Types.ObjectId(id) }))!.request.body).toEqual(body);
});

it("turns concurrent deliveries of one event into one failure, one receipt and the same ID", async () => {
  const e = event();
  const results = await Promise.all(Array.from({ length: 8 }, () => recordApiFailure(scope, e, now)));
  expect(results.filter((r) => !r.duplicate)).toHaveLength(1);
  expect(new Set(results.map((r) => r.id)).size).toBe(1);
  expect(await ApiFailure.countDocuments()).toBe(1);
  expect(await ApiFailureReceipt.countDocuments()).toBe(1);
});

it("returns the original ID for a retry after the failure itself has expired", async () => {
  const e = event();
  const first = await recordApiFailure(scope, e, now);
  await raw("api_failures").deleteOne({ _id: new Types.ObjectId(first.id) }); // what the TTL monitor does
  const retry = await recordApiFailure(scope, e, new Date(now.getTime() + 4 * 24 * 3600_000));
  expect(retry).toEqual({ id: first.id, duplicate: true });
  expect(await ApiFailure.countDocuments()).toBe(0);
  expect(await ApiFailureReceipt.countDocuments()).toBe(1);
});

it("treats the same event ID in another environment or project as a separate failure", async () => {
  const e = event();
  const a = await recordApiFailure(scope, e, now);
  const b = await recordApiFailure({ ...scope, environment: "production" }, e, now);
  const c = await recordApiFailure({ ...scope, projectId: "507f1f77bcf86cd799439012" }, e, now);
  expect([a, b, c].every((r) => !r.duplicate)).toBe(true);
  expect(new Set([a.id, b.id, c.id]).size).toBe(3);
});

it("rejects events outside the intake window before writing, including a retry at the original deadline", async () => {
  const e = event();
  await recordApiFailure(scope, e, now);
  const deadline = new Date(new Date(e.occurredAt).getTime() + OPEN_TTL_MS);
  await expect(recordApiFailure(scope, e, deadline)).rejects.toBeInstanceOf(ApiFailureOutsideWindowError);
  await expect(recordApiFailure(scope, event({ occurredAt: "2026-12-02T10:50:00.001Z" }), now)).rejects.toBeInstanceOf(ApiFailureOutsideWindowError);
  expect(await ApiFailure.countDocuments()).toBe(1);
  expect(await ApiFailureReceipt.countDocuments()).toBe(1);
});

it("writes neither document when the transaction aborts", async () => {
  vi.spyOn(ApiFailure, "create").mockRejectedValueOnce(new Error("forced abort"));
  const e = event();
  await expect(recordApiFailure(scope, e, now)).rejects.toThrow("forced abort");
  expect(await ApiFailure.countDocuments()).toBe(0);
  expect(await ApiFailureReceipt.countDocuments()).toBe(0);
  const retry = await recordApiFailure(scope, e, now);
  expect(retry.duplicate).toBe(false);
});

describe("reading failures", () => {
  const other: FailureScope = { projectId: "507f1f77bcf86cd799439012", environment: "staging" };
  const at = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();
  const seed = async (target: FailureScope, minutesAgo: number, overrides: Record<string, unknown> = {}) =>
    (await recordApiFailure(target, event({ occurredAt: at(minutesAgo), ...overrides }), now)).id;
  const complete = (id: string, completedAt: Date, expiresAt: Date) =>
    raw("api_failures").updateOne({ _id: new Types.ObjectId(id) }, { $set: { completedAt, completedById: new Types.ObjectId(), expiresAt } });

  it("lists open failures newest first without bodies, across environments by default", async () => {
    const older = await seed(scope, 30);
    const newer = await seed({ ...scope, environment: "production" }, 10);
    await seed(other, 5);
    const list = await listApiFailures(scope.projectId, {}, now);
    expect(list.items.map((i) => i.id)).toEqual([newer, older]);
    expect(list.items[0]).toEqual({
      id: newer, environment: "production", occurredAt: at(10), durationMs: 184, method: "POST", route: "/api/orders/:id/confirm",
      statusCode: 502, completedAt: null, expiresAt: new Date(new Date(at(10)).getTime() + OPEN_TTL_MS).toISOString(),
    });
    expect(list.environments).toEqual(["production", "staging"]);
    expect(list.nextCursor).toBeNull();
  });

  it("filters by environment and by open or completed state", async () => {
    const open = await seed(scope, 30);
    const done = await seed(scope, 20);
    const prod = await seed({ ...scope, environment: "production" }, 10);
    await complete(done, now, new Date(now.getTime() + 3 * 24 * 3600_000));
    expect((await listApiFailures(scope.projectId, { status: "open" }, now)).items.map((i) => i.id)).toEqual([prod, open]);
    const completed = await listApiFailures(scope.projectId, { status: "completed" }, now);
    expect(completed.items.map((i) => i.id)).toEqual([done]);
    expect(completed.items[0].completedAt).toBe(now.toISOString());
    expect((await listApiFailures(scope.projectId, { environment: "staging" }, now)).items.map((i) => i.id)).toEqual([open]);
    expect((await listApiFailures(scope.projectId, { environment: "staging" }, now)).environments).toEqual(["production", "staging"]);
  });

  it("offers configured environments before reports arrive and includes legacy QA records under dev", async () => {
    vi.stubEnv("API_FAILURE_SOURCES", JSON.stringify([
      ...["dev", "preprod", "prod"].map((environment, index) => ({
        keyHash: String(index).repeat(64), projectId: scope.projectId, environment,
      })),
      { keyHash: "f".repeat(64), projectId: other.projectId, environment: "other-project" },
    ]));
    try {
      expect((await listApiFailures(scope.projectId, {}, now)).environments).toEqual(["dev", "preprod", "prod"]);
      const legacy = await seed({ ...scope, environment: "qa" }, 30);
      const dev = await seed({ ...scope, environment: "dev" }, 20);
      const done = await seed({ ...scope, environment: "qa" }, 10);
      await complete(done, now, new Date(now.getTime() + COMPLETED_TTL_MS));

      const list = await listApiFailures(scope.projectId, { environment: "dev" }, now);
      expect(list.environments).toEqual(["dev", "preprod", "prod"]);
      expect(list.items).toMatchObject([{ id: dev, environment: "dev" }, { id: legacy, environment: "dev" }]);
      expect((await listApiFailures(scope.projectId, { environment: "qa" }, now)).items.map(({ id }) => id)).toEqual([legacy]);
      expect((await listApiFailures(scope.projectId, { environment: "dev", status: "completed" }, now)).items).toMatchObject([{ id: done, environment: "dev" }]);
      expect(await getApiFailure(scope.projectId, legacy, now)).toMatchObject({ id: legacy, environment: "dev" });
      expect(await raw("api_failures").findOne({ _id: new Types.ObjectId(legacy) })).toMatchObject({ environment: "qa" });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("pages 25 at a time with a stable cursor across equal timestamps", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 30; i++) ids.push(await seed(scope, i < 27 ? 15 : 40 + i));
    const expected = [...ids.slice(0, 27)].sort().reverse().concat(ids.slice(27));
    const first = await listApiFailures(scope.projectId, {}, now);
    expect(first.items).toHaveLength(25);
    expect(first.nextCursor).toEqual(expect.any(String));
    const second = await listApiFailures(scope.projectId, { cursor: first.nextCursor }, now);
    expect(second.nextCursor).toBeNull();
    expect([...first.items, ...second.items].map((i) => i.id)).toEqual(expected);
  });

  it("returns no next page when exactly 25 failures exist", async () => {
    for (let i = 0; i < 25; i++) await seed(scope, i + 1);
    expect((await listApiFailures(scope.projectId, {}, now)).nextCursor).toBeNull();
  });

  it("rejects malformed cursors", async () => {
    const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
    for (const cursor of ["not base64!", encode(["2026-12-02T10:40:12.345Z"]), encode(["2026-12-02T10:40:12Z", "507f1f77bcf86cd799439011"]), encode(["2026-12-02T10:40:12.345Z", "xyz"]), encode({ a: 1 }), "A".repeat(500)]) {
      await expect(listApiFailures(scope.projectId, { cursor }, now), cursor).rejects.toBeInstanceOf(InvalidFailureCursorError);
    }
  });

  it("hides failures whose expiry has passed before the TTL monitor deletes them", async () => {
    const expired = await seed(scope, 30);
    const visible = await seed(scope, 20);
    await raw("api_failures").updateOne({ _id: new Types.ObjectId(expired) }, { $set: { expiresAt: now } });
    await raw("api_failures").updateOne({ _id: new Types.ObjectId(visible) }, { $set: { expiresAt: new Date(now.getTime() + 1) } });
    expect((await listApiFailures(scope.projectId, {}, now)).items.map((i) => i.id)).toEqual([visible]);
    expect(await getApiFailure(scope.projectId, expired, now)).toBeNull();
    expect(await getApiFailure(scope.projectId, visible, now)).not.toBeNull();
  });

  it("opens one failure with its request ID and bodies, keeping omitted bodies absent", async () => {
    const id = await seed(scope, 10, { request: { method: "GET", route: "/api/orders" }, response: { statusCode: 404, body: null } });
    const detail = await getApiFailure(scope.projectId, id, now);
    expect(detail).toMatchObject({ id, environment: "staging", requestId: "req_7dd95f", method: "GET", route: "/api/orders", statusCode: 404, responseBody: null });
    expect(detail && "requestBody" in detail).toBe(false);
    const withBody = await getApiFailure(scope.projectId, await seed(scope, 9), now);
    expect(withBody).toMatchObject({ requestBody: { mode: "standard" }, responseBody: { code: "UPSTREAM_UNAVAILABLE" } });
    const noRequestId = await getApiFailure(scope.projectId, await seed(scope, 8, { requestId: undefined }), now);
    expect(noRequestId && "requestId" in noRequestId).toBe(false);
  });

  it("hides a failure from another project and rejects malformed IDs", async () => {
    const theirs = await seed(other, 10);
    expect(await getApiFailure(scope.projectId, theirs, now)).toBeNull();
    expect(await getApiFailure(scope.projectId, "not-an-id", now)).toBeNull();
    expect(await getApiFailure(scope.projectId, "507f1f77bcf86cd79943901z", now)).toBeNull();
  });
});

describe("completing failures", () => {
  const DAY = 24 * 3600_000;
  const actor = new Types.ObjectId().toHexString();
  const otherActor = new Types.ObjectId().toHexString();
  const seedAt = async (occurredAt: Date, target = scope) => (await recordApiFailure(target, event({ occurredAt: occurredAt.toISOString() }), occurredAt)).id;
  const stored = (id: string) => raw("api_failures").findOne({ _id: new Types.ObjectId(id) });

  it("marks an open failure completed and expires it 3 days later", async () => {
    const id = await seedAt(now);
    const later = new Date(now.getTime() + 2 * 3600_000);
    expect(COMPLETED_TTL_MS).toBe(3 * DAY);
    expect(await completeApiFailure(scope.projectId, id, actor, later)).toEqual({ completedAt: later.toISOString(), expiresAt: new Date(later.getTime() + 3 * DAY).toISOString() });
    expect(await stored(id)).toMatchObject({ completedAt: later, completedById: new Types.ObjectId(actor), expiresAt: new Date(later.getTime() + 3 * DAY) });
  });

  it("extends past the original deadline when completed on day 13", async () => {
    const id = await seedAt(now);
    const day13 = new Date(now.getTime() + 13 * DAY);
    const result = await completeApiFailure(scope.projectId, id, actor, day13);
    expect(result?.expiresAt).toBe(new Date(now.getTime() + 16 * DAY).toISOString());
  });

  it("keeps the first completion when completed again", async () => {
    const id = await seedAt(now);
    const first = await completeApiFailure(scope.projectId, id, actor, new Date(now.getTime() + 1000));
    const second = await completeApiFailure(scope.projectId, id, otherActor, new Date(now.getTime() + 2 * DAY));
    expect(second).toEqual(first);
    expect((await stored(id))!.completedById).toEqual(new Types.ObjectId(actor));
  });

  it("records exactly one completion when users complete concurrently", async () => {
    const id = await seedAt(now);
    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => completeApiFailure(scope.projectId, id, i % 2 ? actor : otherActor, new Date(now.getTime() + 1000 + i))));
    expect(new Set(results.map((r) => JSON.stringify(r))).size).toBe(1);
    const doc = await stored(id);
    expect(results[0]).toEqual({ completedAt: doc!.completedAt.toISOString(), expiresAt: doc!.expiresAt.toISOString() });
  });

  it("leaves the delivery receipt and its expiry unchanged", async () => {
    const id = await seedAt(now);
    const before = await raw("api_failure_receipts").findOne({ failureId: new Types.ObjectId(id) });
    await completeApiFailure(scope.projectId, id, actor, new Date(now.getTime() + 13 * DAY));
    expect(await raw("api_failure_receipts").findOne({ failureId: new Types.ObjectId(id) })).toEqual(before);
  });

  it("returns null for an expired, missing, malformed or cross-project failure", async () => {
    const id = await seedAt(now);
    expect(await completeApiFailure(scope.projectId, id, actor, new Date(now.getTime() + OPEN_TTL_MS))).toBeNull();
    expect((await stored(id))!.completedAt).toBeNull();
    const theirs = await seedAt(now, { ...scope, projectId: "507f1f77bcf86cd799439012" });
    expect(await completeApiFailure(scope.projectId, theirs, actor, now)).toBeNull();
    expect(await completeApiFailure(scope.projectId, new Types.ObjectId().toHexString(), actor, now)).toBeNull();
    expect(await completeApiFailure(scope.projectId, "nope", actor, now)).toBeNull();
  });

  it("returns null when a completed failure's 3 days have passed", async () => {
    const id = await seedAt(now);
    const done = new Date(now.getTime() + DAY);
    await completeApiFailure(scope.projectId, id, actor, done);
    expect(await completeApiFailure(scope.projectId, id, actor, new Date(done.getTime() + 3 * DAY))).toBeNull();
  });
});

describe("purging a deleted project's failures", () => {
  const other: FailureScope = { projectId: "507f1f77bcf86cd799439012", environment: "staging" };

  it("removes every failure and receipt of the project and leaves other projects alone", async () => {
    await recordApiFailure(scope, event(), now);
    await recordApiFailure({ ...scope, environment: "production" }, event(), now);
    const kept = await recordApiFailure(other, event(), now);
    await purgeProjectApiFailures(scope.projectId);
    expect(await ApiFailure.countDocuments({ projectId: new Types.ObjectId(scope.projectId) })).toBe(0);
    expect(await ApiFailureReceipt.countDocuments({ projectId: new Types.ObjectId(scope.projectId) })).toBe(0);
    expect((await ApiFailure.find().lean()).map((f) => f._id.toString())).toEqual([kept.id]);
    expect(await ApiFailureReceipt.countDocuments()).toBe(1);
  });

  it("logs a payload-free diagnostic instead of throwing when cleanup fails", async () => {
    await recordApiFailure(scope, event(), now);
    vi.spyOn(ApiFailure, "deleteMany").mockRejectedValueOnce(new Error("socket closed while deleting UPSTREAM_UNAVAILABLE"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(purgeProjectApiFailures(scope.projectId)).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledOnce();
    expect(JSON.stringify(error.mock.calls)).not.toContain("UPSTREAM_UNAVAILABLE");
    expect(JSON.stringify(error.mock.calls)).toContain(scope.projectId);
  });
});

describe("discarding one event", () => {
  it("removes only that event's failure and receipt in that project and environment", async () => {
    const e = event();
    const target = await recordApiFailure(scope, e, now);
    await recordApiFailure({ ...scope, environment: "production" }, e, now);
    await recordApiFailure({ ...scope, projectId: "507f1f77bcf86cd799439012" }, e, now);
    const unrelated = await recordApiFailure(scope, event(), now);
    await discardApiFailure(scope, e.eventId);
    expect(await ApiFailure.findById(target.id).lean()).toBeNull();
    expect(await ApiFailureReceipt.countDocuments({ failureId: new Types.ObjectId(target.id) })).toBe(0);
    expect(await ApiFailure.countDocuments()).toBe(3);
    expect(await ApiFailureReceipt.countDocuments()).toBe(3);
    expect(await ApiFailure.findById(unrelated.id).lean()).not.toBeNull();
  });
});

describe("a delivery at the end of the intake window", () => {
  it("still deduplicates when the TTL sweep runs right at the 14-day deadline", async () => {
    const e = event();
    const first = await recordApiFailure(scope, e, now);
    const deadline = new Date(new Date(e.occurredAt).getTime() + OPEN_TTL_MS);
    // Everything the TTL monitor may delete at the deadline: the open failure, and any receipt already expired.
    await raw("api_failures").deleteMany({ expiresAt: { $lte: deadline } });
    await raw("api_failure_receipts").deleteMany({ expiresAt: { $lte: deadline } });
    const retry = await recordApiFailure(scope, e, new Date(deadline.getTime() - 1));
    expect(retry).toEqual({ id: first.id, duplicate: true });
    expect(await ApiFailure.countDocuments()).toBe(0);
  });
});

describe("deleting one failure", () => {
  it("deletes a visible failure, keeps its receipt, and a retry cannot recreate it", async () => {
    const e = event();
    const { id } = await recordApiFailure(scope, e, now);
    expect(await deleteApiFailure(scope.projectId, id, now)).toBe(true);
    expect(await ApiFailure.findById(id).lean()).toBeNull();
    expect(await ApiFailureReceipt.countDocuments({ failureId: new Types.ObjectId(id) })).toBe(1);
    expect(await recordApiFailure(scope, e, now)).toEqual({ id, duplicate: true });
    expect(await ApiFailure.countDocuments()).toBe(0);
  });

  it("deletes completed failures too", async () => {
    const { id } = await recordApiFailure(scope, event(), now);
    await completeApiFailure(scope.projectId, id, new Types.ObjectId().toHexString(), now);
    expect(await deleteApiFailure(scope.projectId, id, now)).toBe(true);
  });

  it("returns false for a missing, malformed, expired, already deleted or cross-project failure", async () => {
    const { id } = await recordApiFailure(scope, event(), now);
    expect(await deleteApiFailure("507f1f77bcf86cd799439012", id, now)).toBe(false);
    expect(await deleteApiFailure(scope.projectId, "nope", now)).toBe(false);
    expect(await deleteApiFailure(scope.projectId, new Types.ObjectId().toHexString(), now)).toBe(false);
    expect(await deleteApiFailure(scope.projectId, id, new Date(now.getTime() + OPEN_TTL_MS))).toBe(false);
    expect(await ApiFailure.findById(id).lean()).not.toBeNull();
    expect(await deleteApiFailure(scope.projectId, id, now)).toBe(true);
    expect(await deleteApiFailure(scope.projectId, id, now)).toBe(false);
  });
});
