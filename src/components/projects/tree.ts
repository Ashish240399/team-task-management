import type { ItemRow } from "@/server/queries";
import { deriveParentStatus, isFinished } from "@/lib/domain/workflow";
import { rollupSchedule } from "@/lib/domain/sprints";

export type Rollup = { estimateHours: number; loggedMin: number; doneHours: number };
export type TreeNode = ItemRow & { children: ItemRow[]; rollup: Rollup };

/** TSK-3: tasks with their subtasks; a task with subtasks rolls up their numbers (proposed ones excluded). */
export function buildTree(items: ItemRow[]): TreeNode[] {
  const visibleIds = new Set(items.map((i) => i.id));
  const roots = items.filter((i) => !i.parentId);
  const orphanParents = new Set(items.filter((i) => i.parentId && !visibleIds.has(i.parentId)).map((i) => i.parentId!));
  for (const parentId of orphanParents) {
    const kids = items.filter((i) => i.parentId === parentId);
    // The absent parent's title and shared grouping are context, not a copy of a leaf assignment.
    roots.push({
      id: parentId, projectId: kids[0].projectId, sprintId: kids[0].sprintId, sprintName: kids[0].sprintName,
      parentId: null, type: "task", title: kids[0].parentTitle || "Parent task", description: "",
      priority: "medium", assigneeId: null, estimateHours: 0, loggedMin: 0, isProposed: false,
      status: deriveParentStatus(kids.filter((i) => !i.isProposed).map((i) => i.status)),
      qaRequired: false, qaCycles: 0, submissionCount: 0, branch: null, createdAt: "",
      hasSubtasks: true, tags: [], blockedByItemIds: [], hasHiddenBlockers: false,
      issues: { total: 0, unresolved: 0, awaitingRetest: 0 },
      origin: "original", requestedBy: "", requestedAt: "", isContext: true,
      ...rollupSchedule(kids),
    });
  }
  return roots
    .map((task) => {
      const children = items.filter((i) => i.parentId === task.id);
      const approved = children.filter((c) => !c.isProposed);
      const source = approved.length ? approved : [task];
      const sum = (f: (x: ItemRow) => number) => source.reduce((s, x) => s + f(x), 0);
      return {
        ...task,
        ...(approved.length ? rollupSchedule(approved) : {}),
        children,
        rollup: {
          estimateHours: sum((x) => x.estimateHours),
          loggedMin: sum((x) => x.loggedMin),
          doneHours: sum((x) => (isFinished(x.status) ? x.estimateHours : 0)),
        },
      };
    });
}
