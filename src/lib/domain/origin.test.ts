import { describe, it, expect } from "vitest";
import { defaultOrigin, resolveOrigin, lateSummary, ORIGIN_LABEL } from "./origin";

describe("defaultOrigin", () => {
  it("is Original while planning, late (stakeholder) once the project runs", () => {
    expect(defaultOrigin("planning")).toBe("original");
    expect(defaultOrigin("active")).toBe("late_stakeholder");
    expect(defaultOrigin("on_hold")).toBe("late_stakeholder");
  });
  it("has the agreed labels", () => {
    expect(ORIGIN_LABEL).toEqual({ original: "Original (PRD)", late_stakeholder: "Late — stakeholder", late_missed: "Late — missed by me" });
  });
});

describe("resolveOrigin (legacy fallback)", () => {
  const createdAt = new Date("2026-11-20T10:00:00Z");
  it("treats old change-request items as late from a stakeholder", () => {
    expect(resolveOrigin({ addedViaCrId: "x", createdAt }, "Team Lead")).toEqual({ origin: "late_stakeholder", requestedBy: "Team Lead", requestedAt: createdAt.toISOString() });
  });
  it("treats other old items as original", () => {
    expect(resolveOrigin({ createdAt }, "Team Lead").origin).toBe("original");
  });
  it("keeps explicit values", () => {
    const at = new Date("2026-11-21T08:30:00Z");
    expect(resolveOrigin({ origin: "late_missed", requestedBy: "Ana", requestedAt: at, createdAt }, "Team Lead")).toEqual({ origin: "late_missed", requestedBy: "Ana", requestedAt: at.toISOString() });
  });
});

describe("lateSummary", () => {
  const row = (origin: "original" | "late_stakeholder" | "late_missed", requestedBy: string, estimateHours: number, loggedMin = 0) => ({ origin, requestedBy, estimateHours, loggedMin });

  it("groups late work by requester (case and spacing insensitive) and type", () => {
    const s = lateSummary([
      row("original", "Lead", 30),
      row("late_stakeholder", "Rahul", 6, 60),
      row("late_stakeholder", "rahul ", 4, 30),
      row("late_stakeholder", "Priya", 2),
      row("late_missed", "Lead", 8),
    ]);
    expect(s.totalHours).toBe(50);
    expect(s.lateHours).toBe(20);
    expect(s.latePct).toBe(40);
    expect(s.byRequester).toEqual([
      { name: "Rahul", origin: "late_stakeholder", items: 2, hours: 10, loggedMin: 90 },
      { name: "Lead", origin: "late_missed", items: 1, hours: 8, loggedMin: 0 },
      { name: "Priya", origin: "late_stakeholder", items: 1, hours: 2, loggedMin: 0 },
    ]);
  });

  it("is calm when there's nothing late", () => {
    expect(lateSummary([])).toEqual({ totalHours: 0, lateHours: 0, latePct: 0, byRequester: [] });
    expect(lateSummary([row("original", "Lead", 5)]).latePct).toBe(0);
  });
});
