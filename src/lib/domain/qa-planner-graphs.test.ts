import { describe, expect, it } from "vitest";
import { project, type PItem } from "./projection";

const ids = ["a", "b", "c"];
const edges = ids.flatMap((from) => ids.filter((to) => to !== from).map((to) => [from, to]));
const permutations = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
const base = {
  today: "2026-11-23", holidays: [], overRemainderPct: 25, bufferDays: 1,
  projects: [{ id: "p", startDate: "2026-11-23", deadline: "2026-12-31" }],
};
const item = (id: string, assigneeId = "one", blockedByItemIds: string[] = []): PItem => ({
  id, assigneeId, blockedByItemIds, projectId: "p", estimateHours: 8, actualHours: 0,
  status: "todo", priority: "medium", queueOrder: 0, createdAt: "2026-11-01",
});
const people = ["one", "two"].map((id) => ({ id, hoursPerDay: 8, workDays: [1, 2, 3, 4, 5], leaves: [] }));

// Independent graph validity check: enumerate all possible topological orders.
// The assertions below check dependency, capacity and permutation invariants;
// they do not copy the production scheduler's traversal or date allocation.
function dependencies(mask: number) {
  return ids.map((id) => edges.filter(([, to], i) => to === id && (mask & (1 << i))).map(([from]) => from));
}
function acyclic(deps: string[][]) {
  return permutations.some((order) => order.every((index, position) =>
    deps[index].every((dep) => order.indexOf(ids.indexOf(dep)) < position)));
}

describe("remaining QA: planner graph and boundary coverage (local domain only)", () => {
  it("checks all 25 labeled three-node DAGs, eight assignments, six input orders and four absence setups (4,800 schedules)", () => {
    let checked = 0;
    let graphs = 0;
    for (let mask = 0; mask < 64; mask++) {
      const deps = dependencies(mask);
      if (!acyclic(deps)) continue;
      graphs++;
      for (let assignment = 0; assignment < 8; assignment++) {
        const items = ids.map((id, i) => item(id, assignment & (1 << i) ? "two" : "one", deps[i]));
        for (let absence = 0; absence < 4; absence++) {
          const leave = { from: "2026-11-24", to: "2026-11-25" };
          const calendars = people.map((p) => ({ ...p, leaves: absence & 1 && p.id === "one" ? [leave] : [] }));
          const holidays = absence & 2 ? [{ from: "2026-11-25", to: "2026-11-26" }] : [];
          const reference = project({ ...base, items, people: calendars, holidays });
          for (const permutation of permutations) {
            const actual = project({ ...base, items: permutation.map((i) => items[i]), people: calendars, holidays });
            const context = `graph=${mask}, assignment=${assignment}, absence=${absence}, order=${permutation}`;
            expect(actual, context).toEqual(reference);
            for (const current of items) {
              const projection = actual.items[current.id];
              expect(projection.start, context).not.toBeNull();
              expect(projection.finish, context).toBe(projection.start); // exactly one full-capacity day
              const date = projection.start!;
              const day = new Date(`${date}T12:00:00Z`).getUTCDay();
              expect([1, 2, 3, 4, 5], context).toContain(day);
              const excluded = [...holidays, ...calendars.find((p) => p.id === current.assigneeId)!.leaves];
              expect(excluded.some((r) => r.from <= date && date <= r.to), context).toBe(false);
              for (const dependency of current.blockedByItemIds) {
                expect(actual.items[dependency].finish! < date, context).toBe(true);
              }
            }
            for (const person of people) {
              const dates = items.filter((i) => i.assigneeId === person.id).map((i) => actual.items[i.id].start);
              expect(new Set(dates).size, context).toBe(dates.length); // no double-booked full days
            }
            checked++;
          }
        }
      }
    }
    expect(graphs).toBe(25);
    expect(checked).toBe(4800);
  });

  it("respects a future project start across a cross-person dependency chain", () => {
    const items = [item("a"), { ...item("b", "two", ["a"]), projectId: "future" }, item("c", "one", ["b"])];
    const result = project({ ...base, people, items, projects: [...base.projects, { id: "future", startDate: "2026-11-30", deadline: "2026-12-31" }] });
    expect(result.items.a).toMatchObject({ start: "2026-11-23", finish: "2026-11-23" });
    expect(result.items.b).toMatchObject({ start: "2026-11-30", finish: "2026-11-30" });
    expect(result.items.c).toMatchObject({ start: "2026-12-01", finish: "2026-12-01" });
  });

  it("accounts for fractional effort and leftover capacity without a full extra day", () => {
    const items = [{ ...item("a"), estimateHours: 6 }, { ...item("b"), estimateHours: 3, queueOrder: 1 }];
    const result = project({ ...base, people, items });
    expect(result.items.a).toMatchObject({ start: "2026-11-23", finish: "2026-11-23" });
    expect(result.items.b).toMatchObject({ start: "2026-11-23", finish: "2026-11-24", remainingHours: 3 });
  });

  it("a zero configured over-estimate remainder does not consume the next item's capacity", () => {
    const items = [{ ...item("a"), actualHours: 10 }, { ...item("b"), queueOrder: 1 }];
    const result = project({ ...base, people, items, overRemainderPct: 0 });
    expect(result.items.a).toMatchObject({ remainingHours: 0, overEstimate: true });
    expect(result.items.b).toMatchObject({ start: "2026-11-23", finish: "2026-11-23" });
  });

  it("terminates for all 39 cyclic three-node graphs without asserting that the invalid dependencies are satisfied", () => {
    let checked = 0;
    for (let mask = 0; mask < 64; mask++) {
      const deps = dependencies(mask);
      if (acyclic(deps)) continue;
      const result = project({ ...base, people, items: ids.map((id, i) => item(id, "one", deps[i])) });
      expect(Object.keys(result.items).sort()).toEqual(ids);
      expect(Object.values(result.items).every((p) => p.start && p.finish)).toBe(true);
      checked++;
    }
    expect(checked).toBe(39);
    // BUG-43 remains open: cycle acceptance/breaking is not a valid dependency plan.
  });

  it("returns an unscheduled result within its bounded horizon when no days have capacity", () => {
    const result = project({ ...base, people: [{ ...people[0], workDays: [] }], items: [item("a")] });
    expect(result.items.a).toMatchObject({ start: null, finish: null, remainingHours: 8 });
    // Robustness only: this does not validate live zero-capacity health messaging.
  });
});
