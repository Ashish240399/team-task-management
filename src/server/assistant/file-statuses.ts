import "server-only";
import { revalidatePath } from "next/cache";
import { type FileFinding, type FileUpdate, fileUpdatesSchema } from "@/lib/assistant/status-file";
import { type Status, STATUS_LABEL } from "@/lib/domain/workflow";
import { WorkItem } from "@/server/models";
import { withProjectPlanning } from "@/server/planning-transaction";
import { adminActor, UserError } from "@/server/auth";
import { overrideStatus } from "@/server/work";
import { run } from "@/server/action";
import { defineOperation } from "./operation-definition";

type Candidate = { id: string; title: string; status: Status; parent: boolean; proposed: boolean };
const titleKey = (title: string) => title.normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");

export async function projectCandidates(projectId: string): Promise<Candidate[]> {
  const rows = await WorkItem.find({ projectId }, { title: 1, status: 1, parentId: 1, isProposed: 1 }).lean();
  const parents = new Set(rows.filter(row => row.parentId && !row.isProposed).map(row => String(row.parentId)));
  return rows.map(row => ({ id: String(row._id), title: row.title, status: row.status, parent: parents.has(String(row._id)), proposed: row.isProposed }));
}

function groupByTitle<T extends { title: string }>(rows: T[]) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = titleKey(row.title);
    const entries = groups.get(key);
    if (entries) entries.push(row);
    else groups.set(key, [row]);
  }
  return groups;
}

export function matchFileTasks(findings: FileFinding[], tasks: Candidate[]) {
  const updates: FileUpdate[] = [];
  const skipped: string[] = [];
  const titles = groupByTitle(tasks);
  for (const [key, entries] of groupByTitle(findings)) {
    const row = entries[0];
    const matches = titles.get(key) ?? [];
    const task = matches[0];
    let reason: string;
    if (!matches.length) reason = "no matching task in this project";
    else if (matches.length > 1) reason = "multiple tasks have this name";
    else if (task.proposed) reason = "awaiting approval";
    else if (task.parent) reason = "update its subtasks to change the parent status";
    else if (entries.some(entry => entry.status !== row.status)) reason = "conflicting statuses";
    else if (row.status === null) reason = row.evidence;
    else if (row.status === task.status) reason = `already ${STATUS_LABEL[row.status]}`;
    else {
      updates.push({ itemId: task.id, title: task.title, from: task.status, to: row.status, evidence: row.evidence });
      continue;
    }
    skipped.push(`${row.title} — ${reason}`);
  }
  return { updates, skipped };
}

export const fileStatusOperation = defineOperation({
  id: "applyTaskStatuses", title: "Update task statuses", schema: fileUpdatesSchema,
  execute: ({ projectId, updates }) => run(async () => {
    const admin = await adminActor();
    await withProjectPlanning(projectId, async () => {
      const tasks = await projectCandidates(projectId);
      const matches = matchFileTasks(updates.map(row => ({ ...row, status: row.to })), tasks).updates;
      if (matches.length !== updates.length || matches.some((row, i) => row.itemId !== updates[i].itemId || row.from !== updates[i].from)) {
        throw new UserError("The task names or statuses have changed. Prepare a fresh preview.");
      }
      for (const row of matches) await overrideStatus(admin, row.itemId, row.to, row.evidence);
    });
    revalidatePath("/", "layout");
  }),
});
