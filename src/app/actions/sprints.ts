"use server";
import { withProjectPlanning } from "@/server/planning-transaction";
import { revalidatePath } from "next/cache";
import { Types } from "mongoose";
import { connectDb } from "@/server/db";
import { adminActor, UserError } from "@/server/auth";
import { run } from "@/server/action";
import { audit } from "@/server/audit";
import { Sprint, WorkItem } from "@/server/models";
import { loadProjectSprint, projectSprints, validateSprintDraft } from "@/server/sprints";
import { deleteWorkItems } from "@/server/deletion";
import type { SprintInput } from "@/lib/domain/sprints";

export async function sprintChoicesAction(projectId: string) {
  return run(async () => {
    await connectDb();
    await adminActor();
    return projectSprints(projectId);
  });
}

export async function saveSprintAction(projectId: string, input: SprintInput, sprintId?: string) {
  return run(() => withProjectPlanning(projectId, async () => {
    await connectDb();
    const admin = await adminActor();
    const { scheduleUpdates, ...draft } = await validateSprintDraft(projectId, input, sprintId);
    const before = sprintId ? await Sprint.findById(sprintId).lean() : null;
    const saved = sprintId ? await Sprint.findOneAndUpdate({ _id: sprintId, projectId }, draft, { new: true, runValidators: true }) : await Sprint.create(draft);
    if (scheduleUpdates.length) await WorkItem.bulkWrite(scheduleUpdates.map(({ id, ...dates }) => ({ updateOne: { filter: { _id: id, sprintId, projectId }, update: { $set: dates } } })));
    if (!saved) throw new Error("Sprint no longer exists. Refresh and try again.");
    await audit(admin.id, "sprint", saved.id, before ? "update" : "create", before, { ...draft, scheduleUpdates });
    revalidatePath("/", "layout");
    return { id: saved.id as string };
  }));
}

export async function deleteSprintAction(projectId: string, sprintId: string) {
  return run(async () => {
    if (!Types.ObjectId.isValid(projectId) || !Types.ObjectId.isValid(sprintId)) throw new UserError("Project or sprint not found.");
    return withProjectPlanning(projectId, async () => {
      await connectDb();
      const admin = await adminActor();
      const sprint = await loadProjectSprint(projectId, sprintId);
      const work = await WorkItem.find({ projectId, sprintId }, { _id: 1 }).lean();
      const items = await deleteWorkItems(projectId, work.map((item) => item._id));
      const deleted = await Sprint.deleteOne({ _id: sprintId, projectId });
      if (!deleted.deletedCount) throw new UserError("Sprint no longer exists. Refresh and try again.");
      await audit(admin.id, "sprint", sprintId, "delete", { ...sprint, items }, null);
      revalidatePath("/", "layout");
    });
  });
}
