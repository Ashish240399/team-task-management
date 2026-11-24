import { describe, it, expect } from "vitest";
import { buildTree } from "./tree";
import type { ItemRow } from "@/server/queries";

const row = (id: string, parentId: string | null, est: number, logged: number, status = "todo", isProposed = false) =>
  ({ id, parentId, estimateHours: est, loggedMin: logged, status, isProposed }) as ItemRow;

describe("buildTree (TSK-3 roll-up)", () => {
  it("builds context parents without attributing a child's operational metadata to them", () => {
    const child = {
      ...row("mine", "private-parent", 4, 30), projectId: "project", title: "My subtask", parentTitle: "Private parent",
      type: "subtask", priority: "critical", assigneeId: "dev", qaRequired: true, qaCycles: 3,
      submissionCount: 4, branch: "feature/private", issues: { total: 7, unresolved: 5, awaitingRetest: 2 },
      tags: ["child-only"], blockedByItemIds: ["blocker"], hasHiddenBlockers: true,
      createdAt: "2026-11-01", requestedAt: "2026-11-02", sprintId: "s1", sprintName: "Sprint 1",
      plannedStartDate: "2026-11-30", plannedFinishDate: "2026-12-01",
    } as ItemRow;
    const [parent] = buildTree([child, { ...child, id: "proposed", isProposed: true, plannedStartDate: "2026-12-03", plannedFinishDate: "2026-12-04" }]);
    expect(parent).toMatchObject({
      id: "private-parent", title: "Private parent", type: "task", isContext: true,
      assigneeId: null, priority: "medium", qaRequired: false, qaCycles: 0, submissionCount: 0,
      branch: null, issues: { total: 0, unresolved: 0, awaitingRetest: 0 }, tags: [], blockedByItemIds: [],
      hasHiddenBlockers: false, createdAt: "", requestedAt: "", plannedStartDate: "2026-11-30", plannedFinishDate: "2026-12-01",
    });
    expect(parent.children[0]).toEqual(child);
  });
  it("keeps an assigned subtask visible when its private parent is absent", () => {
    const roots = buildTree([row("mine", "private-parent", 4, 30), row("mine-too", "private-parent", 2, 15)]);
    expect(roots.map((t) => t.id)).toEqual(["private-parent"]);
    expect(roots[0].isContext).toBe(true);
    expect(roots[0].children.map((c) => c.id)).toEqual(["mine", "mine-too"]);
  });
  const tree = buildTree([row("t1", null, 0, 0, "in_progress"), row("s1", "t1", 2, 60, "done"), row("s2", "t1", 3, 30), row("t2", null, 4, 120), row("p", "t1", 0, 0, "todo", true)]);

  it("nests subtasks under their task, keeping order", () => {
    expect(tree.map((t) => t.id)).toEqual(["t1", "t2"]);
    expect(tree[0].children.map((c) => c.id)).toEqual(["s1", "s2", "p"]);
  });
  it("rolls up estimate and logged time from approved subtasks", () => {
    expect(tree[0].rollup).toEqual({ estimateHours: 5, loggedMin: 90, doneHours: 2 });
  });
  it("uses the task's own numbers when it has no subtasks", () => {
    expect(tree[1].rollup).toEqual({ estimateHours: 4, loggedMin: 120, doneHours: 0 });
  });
});

describe("roll-up counts Ready for prod as done", () => {
  it("adds finished subtask hours to doneHours", () => {
    const t = buildTree([row("t", null, 0, 0), row("s", "t", 3, 0, "ready_for_prod")]);
    expect(t[0].rollup.doneHours).toBe(3);
  });
});
