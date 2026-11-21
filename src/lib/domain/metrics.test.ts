import { describe, it, expect } from "vitest";
import { computeMetrics, median } from "./metrics";

const h = (n: number) => n * 3_600_000;
const t0 = Date.parse("2026-11-01T00:00:00Z");

describe("median", () => {
  it("handles odd, even and empty", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

describe("computeMetrics (§5.11)", () => {
  const items = [
    // est 4h, 4h dev, passed first time
    { estimateHours: 4, devMin: 240, reworkMin: 0, status: "done", submissions: [{ number: 1, qaResult: "pass" }] },
    // est 2h, 3h dev (+50%), failed once then passed, 1h rework
    { estimateHours: 2, devMin: 180, reworkMin: 60, status: "done", submissions: [{ number: 1, qaResult: "fail" }, { number: 2, qaResult: "pass" }] },
    // est 6h, 5h dev, no QA
    { estimateHours: 6, devMin: 300, reworkMin: 0, status: "done", submissions: [{ number: 1, qaResult: "not_required" }] },
    // not done yet: only counts for rework
    { estimateHours: 3, devMin: 60, reworkMin: 30, status: "qa_failed", submissions: [{ number: 1, qaResult: "fail" }] },
  ];
  const deps = [
    { requesterId: "me", providerId: "x", keepWorking: false, createdAt: t0, ackAt: null, deliveredAt: null, resolvedAt: t0 + h(5) },
    { requesterId: "me", providerId: "x", keepWorking: true, createdAt: t0, ackAt: null, deliveredAt: null, resolvedAt: t0 + h(50) },
    { requesterId: "y", providerId: "me", keepWorking: false, createdAt: t0, ackAt: t0 + h(1), deliveredAt: t0 + h(4), resolvedAt: null },
    { requesterId: "z", providerId: "me", keepWorking: false, createdAt: t0, ackAt: t0 + h(3), deliveredAt: t0 + h(8), resolvedAt: null },
  ];
  const m = computeMetrics({ userId: "me", items, deps, workedMin: 1800, capacityHours: 40, tolerancePct: 10, now: t0 + h(100) });

  it("estimate accuracy = Σ estimate ÷ Σ actual dev hours on completed items", () => {
    expect(m.estimateAccuracy).toEqual({ value: 1, sample: 3 }); // 12 ÷ 12
  });
  it("within-estimate rate with tolerance", () => {
    expect(m.withinEstimateRate).toEqual({ value: 67, sample: 3 });
  });
  it("QA first-pass rate counts only QA'd items", () => {
    expect(m.qaFirstPassRate).toEqual({ value: 50, sample: 2 });
  });
  it("average submissions to pass", () => {
    expect(m.avgSubmissionsToPass).toEqual({ value: 1.5, sample: 2 });
  });
  it("rework hours include unfinished items", () => {
    expect(m.reworkHours).toBe(1.5);
  });
  it("blocked hours only for dependencies that blocked me", () => {
    expect(m.blockedHours).toBe(5);
  });
  it("dependency responsiveness as medians, and block-cause count (DEP-7)", () => {
    expect(m.responsiveness).toEqual({ ackHours: 2, deliverHours: 6, sample: 2 });
    expect(m.timesCausedBlock).toBe(2);
  });
  it("utilization and throughput", () => {
    expect(m.utilization).toBe(75);
    expect(m.throughput).toEqual({ items: 3, hours: 12 });
  });
  it("returns nulls with sample 0 when there's no data", () => {
    const e = computeMetrics({ userId: "me", items: [], deps: [], workedMin: 0, capacityHours: 0, tolerancePct: 10, now: t0 });
    expect(e.estimateAccuracy).toEqual({ value: null, sample: 0 });
    expect(e.utilization).toBeNull();
  });
});

describe("Ready for prod counts as completed", () => {
  it("includes Ready-for-prod items in throughput and accuracy", () => {
    const m = computeMetrics({ userId: "me", items: [{ estimateHours: 2, devMin: 120, reworkMin: 0, status: "ready_for_prod", submissions: [{ number: 1, qaResult: "pass" }] }], deps: [], workedMin: 0, capacityHours: 0, tolerancePct: 10, now: 0 });
    expect(m.throughput).toEqual({ items: 1, hours: 2 });
    expect(m.qaFirstPassRate).toEqual({ value: 100, sample: 1 });
  });
});
