// @vitest-environment node
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import mongoose from "mongoose";
import { connectDb } from "@/server/db";
import { withMutationTransaction } from "@/server/planning-transaction";
import { startTestReplSet, type TestReplSet } from "./replset";

let replSet: TestReplSet;
const Probe = mongoose.models.ReplSetProbe ?? mongoose.model("ReplSetProbe", new mongoose.Schema({ label: String }), "replset_probe");

beforeAll(async () => { replSet = await startTestReplSet(); }, 180_000);
afterAll(async () => { await replSet?.stop(); });

it("points the app's shared connection at an isolated replica-set database", async () => {
  expect(process.env.MONGODB_URI).toBe(replSet.uri);
  expect(await connectDb()).toBe(mongoose);
  expect(mongoose.connection.readyState).toBe(1);
  expect(mongoose.connection.db!.databaseName).toMatch(/^teamtrack_test_[0-9a-f]{12}$/);
});

it("commits a transaction run through the app's mutation transaction", async () => {
  await withMutationTransaction(async () => { await Probe.create({ label: "committed" }); });
  expect(await Probe.countDocuments({ label: "committed" })).toBe(1);
});

it("rolls back every write when the transaction aborts", async () => {
  await expect(withMutationTransaction(async () => {
    await Probe.create({ label: "aborted" });
    throw new Error("abort on purpose");
  })).rejects.toThrow("abort on purpose");
  expect(await Probe.countDocuments({ label: "aborted" })).toBe(0);
});

it("restores the previous connection settings when stopped", async () => {
  const second = await startTestReplSet();
  const uri = second.uri;
  await second.stop();
  expect(process.env.MONGODB_URI).toBe(replSet.uri);
  expect(uri).not.toBe(replSet.uri);
  // The outer replica set reconnects on demand after the inner one tears down.
  expect(await connectDb()).toBe(mongoose);
  expect(await Probe.countDocuments({ label: "committed" })).toBe(1);
}, 180_000);
