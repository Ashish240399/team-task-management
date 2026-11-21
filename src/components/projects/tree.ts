import type { ItemRow } from "@/server/queries";
import { isFinished } from "@/lib/domain/workflow";

export type Rollup = { estimateHours: number; loggedMin: number; doneHours: number };
export type TreeNode = ItemRow & { children: ItemRow[]; rollup: Rollup };

/** TSK-3: tasks with their subtasks; a task with subtasks rolls up their numbers (proposed ones excluded). */
export function buildTree(items: ItemRow[]): TreeNode[] {
  return items
    .filter((i) => !i.parentId)
    .map((task) => {
      const children = items.filter((i) => i.parentId === task.id);
      const approved = children.filter((c) => !c.isProposed);
      const source = approved.length ? approved : [task];
      const sum = (f: (x: ItemRow) => number) => source.reduce((s, x) => s + f(x), 0);
      return {
        ...task,
        children,
        rollup: {
          estimateHours: sum((x) => x.estimateHours),
          loggedMin: sum((x) => x.loggedMin),
          doneHours: sum((x) => (isFinished(x.status) ? x.estimateHours : 0)),
        },
      };
    });
}
