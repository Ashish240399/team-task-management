// @vitest-environment node
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const init = vi.hoisted(() => ({ calls: 0, failFirst: true }));
vi.mock("./models", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./models")>();
  return {
    ...actual,
    ensureApiFailureCollections: async () => {
      init.calls += 1;
      if (init.failFirst) { init.failFirst = false; throw new Error("index build interrupted"); }
      return actual.ensureApiFailureCollections();
    },
  };
});
import { randomUUID } from "node:crypto";
import { apiFailureEventSchema } from "@/lib/api-failures";
import { startTestReplSet, type TestReplSet } from "@/server/test-utils/replset";
import { ApiFailure, ApiFailureReceipt } from "./models";
import { recordApiFailure } from "./store";

let replSet: TestReplSet;
beforeAll(async () => { replSet = await startTestReplSet(); }, 180_000);
afterAll(async () => { await replSet?.stop(); });

const now = new Date("2026-12-02T10:45:00.000Z");
const event = () => apiFailureEventSchema.parse({ eventId: randomUUID(), occurredAt: "2026-12-02T10:40:12.345Z", durationMs: 1, request: { method: "GET", route: "/x" }, response: { statusCode: 500 } });
const scope = { projectId: "507f1f77bcf86cd799439011", environment: "staging" };

it("prepares collections before the first write, retries after a failed preparation, then reuses it", async () => {
  await expect(recordApiFailure(scope, event(), now)).rejects.toThrow("index build interrupted");
  expect(await ApiFailure.countDocuments()).toBe(0);
  expect(await ApiFailureReceipt.countDocuments()).toBe(0);
  expect((await recordApiFailure(scope, event(), now)).duplicate).toBe(false);
  expect(init.calls).toBe(2);
  await recordApiFailure(scope, event(), now);
  expect(init.calls).toBe(2);
  const receiptIndexes = await ApiFailureReceipt.collection.indexes();
  expect(receiptIndexes.some((i) => i.unique && JSON.stringify(i.key) === JSON.stringify({ projectId: 1, environment: 1, eventId: 1 }))).toBe(true);
});
