// @vitest-environment node
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { randomUUID } from "node:crypto";
import { Types } from "mongoose";
import { apiFailureEventSchema, OPEN_TTL_MS, type ApiFailureEvent } from "@/lib/api-failures";
import { startTestReplSet, type TestReplSet } from "@/server/test-utils/replset";
import { ApiFailure, ApiFailureReceipt, ensureApiFailureCollections } from "./models";
import { ApiFailureOutsideWindowError, recordApiFailure, type FailureScope } from "./store";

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
  expect(receipt).toEqual({ projectId: new Types.ObjectId(scope.projectId), environment: "staging", eventId: e.eventId, failureId: new Types.ObjectId(result.id), expiresAt: new Date(occurred.getTime() + OPEN_TTL_MS) });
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
