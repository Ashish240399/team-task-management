import { describe, it, expect } from "vitest";
import { project, type PItem } from "./projection";

const people = [
  { id: "ana", workDays: [1, 2, 3, 4, 5], hoursPerDay: 8, leaves: [] },
  { id: "ben", workDays: [1, 2, 3, 4, 5], hoursPerDay: 8, leaves: [{ from: "2026-11-24", to: "2026-11-24" }] },
];
const projects = [{ id: "P", startDate: "2026-11-01", deadline: "2026-12-04" }];
const base = { today: "2026-11-23", holidays: [], overRemainderPct: 25, bufferDays: 1 }; // Mon 23 Nov

let n = 0;
const item = (p: Partial<PItem>): PItem => ({
  id: `i${++n}`,
  projectId: "P",
  assigneeId: "ana",
  estimateHours: 8,
  actualHours: 0,
  status: "todo",
  priority: "medium",
  queueOrder: 0,
  createdAt: `2026-11-0${(n % 9) + 1}T00:00:00Z`,
  blockedByItemIds: [],
  ...p,
});

describe("project (§5.10)", () => {
  it("fills a person's day then rolls into the next", () => {
    const a = item({ id: "a", estimateHours: 6, createdAt: "2026-11-01T00:00:00Z" });
    const b = item({ id: "b", estimateHours: 6, createdAt: "2026-11-02T00:00:00Z" });
    const r = project({ ...base, items: [a, b], people, projects });
    expect(r.items.a).toMatchObject({ start: "2026-11-23", finish: "2026-11-23", remainingHours: 6 });
    expect(r.items.b).toMatchObject({ start: "2026-11-23", finish: "2026-11-24" });
  });

  it("skips weekends", () => {
    const r = project({ ...base, today: "2026-11-26", items: [item({ id: "w", estimateHours: 20 })], people, projects });
    expect(r.items.w).toMatchObject({ start: "2026-11-26", finish: "2026-11-30" });
  });

  it("skips leave and holidays", () => {
    const r = project({ ...base, holidays: [{ from: "2026-11-25", to: "2026-11-25" }], items: [item({ id: "l", assigneeId: "ben", estimateHours: 16 })], people, projects });
    // ben: Mon 23 (8), Tue 24 leave, Wed 25 holiday, Thu 26 (8)
    expect(r.items.l).toMatchObject({ start: "2026-11-23", finish: "2026-11-26" });
  });

  it("does not start before the project's start date", () => {
    const r = project({ ...base, items: [item({ id: "f", projectId: "F" })], people, projects: [{ id: "F", startDate: "2026-11-30", deadline: "2026-12-31" }] });
    expect(r.items.f).toMatchObject({ start: "2026-11-30", finish: "2026-11-30" });
  });

  it("orders by priority before creation", () => {
    const low = item({ id: "low", priority: "low", createdAt: "2026-11-01T00:00:00Z" });
    const crit = item({ id: "crit", priority: "critical", createdAt: "2026-11-05T00:00:00Z" });
    const r = project({ ...base, items: [low, crit], people, projects });
    expect(r.items.crit.start).toBe("2026-11-23");
    expect(r.items.low.start).toBe("2026-11-24");
  });

  it("uses the admin's manual order within a priority", () => {
    const x = item({ id: "x", queueOrder: 2, createdAt: "2026-11-01T00:00:00Z" });
    const y = item({ id: "y", queueOrder: 1, createdAt: "2026-11-02T00:00:00Z" });
    const r = project({ ...base, items: [x, y], people, projects });
    expect(r.items.y.start).toBe("2026-11-23");
    expect(r.items.x.start).toBe("2026-11-24");
  });

  it("can't start before the task it is blocked by finishes, even across people", () => {
    const a = item({ id: "A", assigneeId: "ana", estimateHours: 16 });
    const b = item({ id: "B", assigneeId: "ben", estimateHours: 4, blockedByItemIds: ["A"] });
    const r = project({ ...base, items: [b, a], people, projects });
    expect(r.items.A.finish).toBe("2026-11-24");
    expect(r.items.B).toMatchObject({ start: "2026-11-25", finish: "2026-11-25" });
  });

  it("assumes 25% left when over estimate and flags it", () => {
    const r = project({ ...base, items: [item({ id: "o", estimateHours: 4, actualHours: 5, status: "in_progress" })], people, projects });
    expect(r.items.o).toMatchObject({ remainingHours: 1, overEstimate: true });
  });

  it("subtracts actual time from the estimate", () => {
    const r = project({ ...base, items: [item({ id: "p", estimateHours: 10, actualHours: 4, status: "paused" })], people, projects });
    expect(r.items.p).toMatchObject({ remainingHours: 6, overEstimate: false, finish: "2026-11-23" });
  });

  it("ignores done and unassigned items", () => {
    const r = project({ ...base, items: [item({ id: "d", status: "done" }), item({ id: "u", assigneeId: null })], people, projects });
    expect(r.items.d).toBeUndefined();
    expect(r.items.u).toBeUndefined();
    expect(r.projects.P).toEqual({ finish: null, health: "on_track" });
  });

  describe("project finish and health", () => {
    const run = (hours: number) => project({ ...base, items: [item({ id: "h", estimateHours: hours })], people, projects: [{ id: "P", startDate: "2026-11-01", deadline: "2026-11-27" }] });
    it("is on track when finishing at least a buffer day early", () => {
      expect(run(32).projects.P).toEqual({ finish: "2026-11-26", health: "on_track" }); // Thu, buffer day = Thu
    });
    it("is at risk inside the buffer", () => {
      expect(run(40).projects.P).toEqual({ finish: "2026-11-27", health: "at_risk" });
    });
    it("will miss after the deadline", () => {
      expect(run(48).projects.P).toEqual({ finish: "2026-11-30", health: "will_miss" });
    });
  });
});

describe("finished work (Ready for prod)", () => {
  it("fits current sprint work into earlier free days when future work has higher priority", () => {
    const r = project({ ...base, items: [item({ id: "future", priority: "critical", plannedStartDate: "2026-12-07", estimateHours: 8 }), item({ id: "current", plannedStartDate: "2026-11-23", estimateHours: 8 })], people, projects });
    expect(r.items.current).toMatchObject({ start: "2026-11-23", finish: "2026-11-23" });
    expect(r.items.future.start).toBe("2026-12-07");
  });
  it("does not schedule a sprint task before its planned development start", () => {
    const r = project({ ...base, items: [item({ id: "sprint", plannedStartDate: "2026-11-26", developmentDeadline: "2026-11-26", estimateHours: 16 })], people, projects });
    expect(r.items.sprint).toMatchObject({ start: "2026-11-26", finish: "2026-11-27", missesDevelopment: true });
  });
  it("doesn't schedule Ready-for-prod items", () => {
    const r = project({ ...base, items: [item({ id: "rp", status: "ready_for_prod" })], people, projects });
    expect(r.items.rp).toBeUndefined();
  });
});
