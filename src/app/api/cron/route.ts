import { NextResponse } from "next/server";
import { connectDb } from "@/server/db";
import { TimeLog } from "@/server/models";
import { getRunningLog } from "@/server/work";

/** Daily safety net (Vercel Cron): auto-pause timers left running past the cutoff (TMR-5). */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  await connectDb();
  const running = await TimeLog.find({ endedAt: null, source: "timer" }, { userId: 1 }).lean();
  let paused = 0;
  for (const r of running) if (!(await getRunningLog(r.userId.toString()))) paused++;
  return NextResponse.json({ checked: running.length, autoPaused: paused });
}
