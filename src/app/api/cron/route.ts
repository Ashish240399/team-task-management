import { NextResponse } from "next/server";
import { connectDb } from "@/server/db";
import { Settings, TimeLog, User } from "@/server/models";
import { getRunningLog } from "@/server/work";
import { persistProjections } from "@/server/jobs";
import { notify } from "@/server/audit";

/**
 * Daily job (Vercel Cron): auto-pause timers left running past the cutoff (TMR-5),
 * refresh projections + health and send deadline/risk alerts (§5.10, NTF-2),
 * and a weekly backup reminder to the admin (§8).
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  await connectDb();
  const running = await TimeLog.find({ endedAt: null, source: "timer" }, { userId: 1, workItemId: 1 }).lean();
  let paused = 0;
  for (const r of running) if (!(await getRunningLog(r.userId.toString(), r.workItemId.toString()))) paused++;

  await persistProjections();

  const s = await Settings.findOne({ key: "global" });
  const weekAgo = Date.now() - 6.5 * 86_400_000;
  if (!s?.lastBackupReminder || s.lastBackupReminder.getTime() < weekAgo) {
    const admins = await User.find({ roles: "admin", isActive: true }, { _id: 1 }).lean();
    await notify(admins.map((a) => a._id.toString()), { type: "backup", text: "Weekly reminder: download a backup (Settings → Export all data).", href: "/settings" });
    await Settings.updateOne({ key: "global" }, { lastBackupReminder: new Date() }, { upsert: true });
  }
  return NextResponse.json({ checked: running.length, autoPaused: paused, projections: "refreshed" });
}
