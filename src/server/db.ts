import mongoose from "mongoose";

type Cache = { conn: typeof mongoose | null; promise: Promise<typeof mongoose> | null };
const g = globalThis as unknown as { _mongoose?: Cache };
const cache: Cache = (g._mongoose ??= { conn: null, promise: null });

/** One shared connection per server instance (survives hot reloads in dev). */
export async function connectDb(uri = process.env.MONGODB_URI) {
  if (cache.conn) return cache.conn;
  if (!uri) throw new Error("Missing environment variable MONGODB_URI. See .env.example.");
  cache.promise ??= mongoose.connect(uri, { bufferCommands: false, serverSelectionTimeoutMS: 10_000 });
  try {
    cache.conn = await cache.promise;
  } catch (e) {
    cache.promise = null;
    throw e;
  }
  return cache.conn;
}
