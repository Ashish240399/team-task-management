import { describe, it, expect } from "vitest";
import { applyChanges, previewChanges, snapshotBaseline, diffBaselines } from "./change-request";
import type { PItem } from "./projection";

const people = [
  { id: "ana", workDays: [1, 2, 3, 4, 5], hoursPerDay: 8, leaves: [] },
  { id: "ben", workDays: [1, 2, 3, 4, 5], hoursPerDay: 8, leaves: [] },
];
const projects = [{ id: "P", startDate: "2026-11-01", deadline: "2026-11-27" }];
const mk = (id: string, assigneeId: string, estimateHours: number): PItem => ({
  id, projectId: "P", assigneeId, estimateHours, actualHours: 0, status: "todo", priority: "medium", queueOrder: 0, createdAt: "2026-11-01T00:00:00Z", blockedByItemIds: [],
});
const items = [mk("a", "ana", 16), mk("b", "ben", 8)];
const ctx = { people, projects, today: "2026-11-23", holidays: [], overRemainderPct: 25, bufferDays: 1 };

describe("applyChanges (CHG-1)", () => {
  it("adds, removes and re-estimates", () => {
    const out = applyChanges(items, "P", [
      { kind: "add", tempId: "n1", title: "New", assigneeId: "ben", estimateHours: 4, priority: "high" },
      { kind: "remove", itemId: "b" },
      { kind: "reestimate", itemId: "a", estimateHours: 20 },
    ]);
    expect(out.map((i) => [i.id, i.estimateHours])).toEqual([["a", 20], ["new:n1", 4]]);
  });
});

describe("previewChanges (CHG-2)", () => {
  it("shows new finish, health and whose queue grows", () => {
    const p = previewChanges({ ...ctx, items, projectId: "P", changes: [{ kind: "add", tempId: "x", title: "Payments", assigneeId: "ana", estimateHours: 24, priority: "medium" }] });
    expect(p.before).toEqual({ finish: "2026-11-24", health: "on_track", totalHours: 24 });
    expect(p.after).toEqual({ finish: "2026-11-27", health: "at_risk", totalHours: 48 });
    expect(p.workload).toEqual([{ personId: "ana", before: 16, after: 40 }]);
  });
});

describe("baselines (PRJ-8, CHG-3)", () => {
  it("snapshots estimates and assignees", () => {
    expect(snapshotBaseline(items)).toEqual({ items: [{ id: "a", estimateHours: 16, assigneeId: "ana" }, { id: "b", estimateHours: 8, assigneeId: "ben" }], totalHours: 24 });
  });
  it("diffs two baselines", () => {
    const v1 = snapshotBaseline(items);
    const v2 = snapshotBaseline([mk("a", "ana", 20), mk("c", "ben", 2)]);
    expect(diffBaselines(v1, v2)).toEqual({ hoursDelta: -2, added: ["c"], removed: ["b"], changed: ["a"] });
  });
});

describe("workload ignores finished work", () => {
  it("leaves Ready-for-prod items out of queues", () => {
    const p = previewChanges({ ...ctx, items: [{ ...mk("z", "ana", 8), status: "ready_for_prod" }], projectId: "P", changes: [{ kind: "add", tempId: "q", title: "X", assigneeId: "ana", estimateHours: 4, priority: "medium" }] });
    expect(p.workload).toEqual([{ personId: "ana", before: 0, after: 4 }]);
  });
});
