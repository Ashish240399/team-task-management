import { NextResponse } from "next/server";
import { connectDb } from "@/server/db";
import { TimeLog } from "@/server/models";
import { getRunningLog } from "@/server/work";

export const dynamic = "force-dynamic";

/** Frequent timer maintenance is independent of the nightly planning/backup job. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  await connectDb();
  const running = await TimeLog.find({ endedAt: null, source: "timer" }, { userId: 1, workItemId: 1 }).lean();
  let autoPaused = 0;
  for (const log of running) {
    if (!(await getRunningLog(String(log.userId), String(log.workItemId)))) autoPaused++;
  }
  return NextResponse.json({ checked: running.length, autoPaused });
}
