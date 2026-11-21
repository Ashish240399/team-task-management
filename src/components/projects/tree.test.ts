import { describe, it, expect } from "vitest";
import { buildTree } from "./tree";

const row = (id: string, parentId: string | null, est: number, logged: number, status = "todo", isProposed = false) =>
  ({ id, parentId, estimateHours: est, loggedMin: logged, status, isProposed }) as never;

describe("buildTree (TSK-3 roll-up)", () => {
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
