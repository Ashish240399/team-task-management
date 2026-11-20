import "server-only";
import { Types } from "mongoose";
import { connectDb } from "./db";
import { Project, User, WorkItem } from "./models";
import { notify } from "./audit";
import { getProjection } from "./planning";

/** Persist projections and health (nightly) and notify when a project slips (NTF-2). */
export async function persistProjections() {
  await connectDb();
  const { items, projects, input } = await getProjection();
  const writes = Object.entries(items).map(([id, p]) => ({ updateOne: { filter: { _id: new Types.ObjectId(id) }, update: { projectedStart: p.start, projectedFinish: p.finish } } }));
  if (writes.length) await WorkItem.bulkWrite(writes);
  const admins = (await User.find({ roles: "admin", isActive: true }, { _id: 1 }).lean()).map((a) => a._id.toString());
  for (const p of input.projects) {
    const doc = await Project.findById(p.id);
    if (!doc) continue;
    const next = projects[p.id];
    const worse = (h: string | null | undefined) => ({ on_track: 0, at_risk: 1, will_miss: 2 })[h ?? "on_track"] ?? 0;
    if (doc.status === "active" && worse(next.health) > worse(doc.health)) {
      await notify([...admins, ...doc.memberIds.map(String)], { type: "project_risk", text: `${doc.name} is now ${next.health === "will_miss" ? "projected to miss" : "at risk of missing"} its deadline (projected finish ${next.finish}).`, href: `/projects/${p.id}` });
    }
    const daysLeft = Math.round((Date.parse(p.deadline) - Date.parse(input.today)) / 86_400_000);
    if (doc.status === "active" && daysLeft >= 0 && daysLeft <= 3 && !doc.deadlineNotified) {
      await notify([...admins, ...doc.memberIds.map(String)], { type: "deadline_soon", text: `${doc.name}: deadline in ${daysLeft} day${daysLeft === 1 ? "" : "s"} (${p.deadline}).`, href: `/projects/${p.id}` });
      doc.deadlineNotified = true;
    }
    doc.health = next.health;
    doc.projectedFinish = next.finish;
    await doc.save();
  }
}
