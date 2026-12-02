import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { connectDb } from "@/server/db";

/** Same MongoDB release as tests/e2e/task-import.ts so one downloaded binary serves both. */
export const TEST_MONGODB_VERSION = "8.0.9";

export type TestReplSet = { uri: string; stop: () => Promise<void> };

type Cache = { conn: typeof mongoose | null; promise: Promise<typeof mongoose> | null };
const cache = () => (globalThis as unknown as { _mongoose?: Cache })._mongoose;

async function dropSharedConnection() {
  await mongoose.disconnect();
  const shared = cache();
  if (shared) { shared.conn = null; shared.promise = null; }
}

/**
 * Start a single-node in-memory replica set (transactions need one), point MONGODB_URI at a fresh
 * database on it and connect the app's shared connection. `stop()` disconnects, stops the server
 * and restores the previous MONGODB_URI, so `connectDb()` reconnects to whatever was there before.
 * Starting a second one takes over the single shared connection until it stops. The first run downloads
 * MongoDB, so give the `beforeAll` that calls this a long timeout (180 s). Test-only: never import this
 * from application code.
 */
export async function startTestReplSet(): Promise<TestReplSet> {
  const server = await MongoMemoryReplSet.create({ binary: { version: TEST_MONGODB_VERSION }, replSet: { count: 1, storageEngine: "wiredTiger" } });
  const previousUri = process.env.MONGODB_URI;
  const restoreUri = () => {
    if (previousUri === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = previousUri;
  };
  const uri = server.getUri(`teamtrack_test_${randomBytes(6).toString("hex")}`);
  try {
    await dropSharedConnection();
    process.env.MONGODB_URI = uri;
    await connectDb(uri);
  } catch (error) {
    // The caller never receives stop(), so tear down here rather than leak a mongod.
    restoreUri();
    await server.stop().catch(() => undefined);
    throw error;
  }
  let stopped = false;
  return {
    uri,
    async stop() {
      if (stopped) return;
      stopped = true;
      try {
        await dropSharedConnection();
        await server.stop();
      } finally {
        restoreUri();
      }
    },
  };
}
