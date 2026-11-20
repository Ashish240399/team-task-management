import { Types } from "mongoose";

type Plain = string | number | boolean | null | Plain[] | { [k: string]: Plain };

function walk(v: unknown): Plain {
  if (v === null || v === undefined) return null;
  if (v instanceof Types.ObjectId) return v.toString();
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return v.map(walk);
  if (typeof v === "object") {
    const out: Record<string, Plain> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      if (k === "__v") continue;
      out[k === "_id" ? "id" : k] = walk(val);
    }
    return out;
  }
  return v as Plain;
}

/** Convert lean Mongo docs into plain JSON-safe props for client components. */
export function serialize<T = unknown>(v: unknown): T {
  return walk(v) as T;
}
