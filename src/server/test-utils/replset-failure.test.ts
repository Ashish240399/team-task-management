// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ connectDb: vi.fn(), disconnect: vi.fn(), stop: vi.fn() }));
vi.mock("@/server/db", () => ({ connectDb: m.connectDb }));
vi.mock("mongoose", () => ({ default: { disconnect: m.disconnect } }));
vi.mock("mongodb-memory-server", () => ({
  MongoMemoryReplSet: { create: vi.fn(async () => ({ getUri: (db: string) => `mongodb://127.0.0.1:1/${db}?replicaSet=testset`, stop: m.stop })) },
}));
import { startTestReplSet } from "./replset";

const previous = "mongodb://previous.test/teamtrack";
beforeEach(() => {
  vi.resetAllMocks();
  m.disconnect.mockResolvedValue(undefined);
  m.stop.mockResolvedValue(true);
  m.connectDb.mockResolvedValue(undefined);
  process.env.MONGODB_URI = previous;
});
afterEach(() => { delete process.env.MONGODB_URI; });

it("stops the started server and restores MONGODB_URI when connecting fails", async () => {
  m.connectDb.mockRejectedValue(new Error("server selection timed out"));
  await expect(startTestReplSet()).rejects.toThrow("server selection timed out");
  expect(m.stop).toHaveBeenCalledTimes(1);
  expect(process.env.MONGODB_URI).toBe(previous);
});

it("restores MONGODB_URI even when stopping the server fails", async () => {
  const replSet = await startTestReplSet();
  expect(process.env.MONGODB_URI).toBe(replSet.uri);
  m.stop.mockRejectedValue(new Error("mongod would not exit"));
  await expect(replSet.stop()).rejects.toThrow("mongod would not exit");
  expect(process.env.MONGODB_URI).toBe(previous);
});
