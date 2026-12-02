import { NextResponse } from "next/server";
import { sessionUnauthorized } from "@/lib/session-response";
import mongoose from "mongoose";
import { connectDb } from "@/server/db";
import { getCurrentUser } from "@/server/auth";
import { audit } from "@/server/audit";

/** §5.16 "Export all data (JSON)". Admin only. Password hashes/ciphertexts, sessions and short-lived API failure records are left out. */
export async function GET() {
  const me = await getCurrentUser();
  if (!me) return sessionUnauthorized();
  if (!me.isAdmin) return NextResponse.json({ error: "Only the admin can export data." }, { status: 403 });
  await connectDb();
  const db = mongoose.connection.db!;
  const names = (await db.listCollections().toArray()).map((c) => c.name).filter((n) => !["sessions", "pushsubscriptions", "taskimportdrafts", "api_failures", "api_failure_receipts"].includes(n) && !n.toLowerCase().startsWith("assistant"));
  const out: Record<string, unknown[]> = {};
  for (const n of names.sort()) {
    const projection = n === "users" ? { passwordHash: 0, passwordEnc: 0 } : {};
    out[n] = await db.collection(n).find({}, { projection }).toArray();
  }
  await audit(me.id, "export", null, "export_all", null, { collections: names });
  const date = new Date().toISOString().slice(0, 10);
  return new NextResponse(JSON.stringify({ exportedAt: new Date().toISOString(), app: "TeamTrack", data: out }, null, 2), {
    headers: { "content-type": "application/json", "content-disposition": `attachment; filename="teamtrack-backup-${date}.json"` },
  });
}
