import { expect, it } from "vitest";
import { proposalImpact, proposalCapacity } from "./proposals";
import { proposeSchema } from "@/lib/validation";
const parent = { estimateHours: 8, plannedStartDate: "2026-11-30", plannedFinishDate: "2026-12-02" };
it("preserves remaining work when the first subtask uses part of the parent budget", () => {
  expect(proposalImpact(parent, [], { estimateHours: 3, plannedStartDate: "2026-12-01", plannedFinishDate: "2026-12-01" })).toMatchObject({ currentHours: 8, resultingHours: 8, remainderHours: 5, requiresScopeApproval: false, plannedStartDate: "2026-11-30", plannedFinishDate: "2026-12-02" });
});
it("uses approved siblings rather than double counting the parent", () => {
  expect(proposalImpact(parent, [{ ...parent, estimateHours: 6 }], { ...parent, estimateHours: 6 })).toMatchObject({ currentHours: 6, resultingHours: 12, requiresScopeApproval: true, remainderHours: 0 });
});
it("flags a date extension even when the first split keeps the same total hours", () => {
  expect(proposalImpact(parent, [], { estimateHours: 4, plannedStartDate: "2026-11-30", plannedFinishDate: "2026-12-03" })).toMatchObject({ resultingHours: 8, requiresScopeApproval: true, plannedFinishDate: "2026-12-03" });
});
it("does not add pending proposals to committed totals", () => {
  expect(proposalImpact(parent, [{ ...parent, estimateHours: 3 }, { ...parent, estimateHours: 99, isProposed: true }], { ...parent, estimateHours: 2 })).toMatchObject({ currentHours: 3, resultingHours: 5 });
});
it("requires developer estimates, dates, and a reason rather than dropping them", () => {
  expect(proposeSchema.safeParse({ title: "Validation" }).success).toBe(false);
  const request = { title: "Validation", description: "Edge cases", estimateHours: 12, plannedStartDate: "2026-11-30", plannedFinishDate: "2026-12-02", reason: "Additional validation discovered" };
  expect(proposeSchema.parse(request)).toMatchObject(request);
});
it("warns when approved allocations and a proposal compete for the same capacity", () => {
  const candidate = { estimateHours: 8, plannedStartDate: "2026-11-30", plannedFinishDate: "2026-12-01" };
  const context = { assigneeName: "Alex", workDays: [1, 2, 3, 4, 5], hoursPerDay: 8, leaves: [], includeRemainder: false, allocations: [{ ...candidate, estimateHours: 16 }] };
  expect(proposalCapacity(context, candidate, parent, 0)).toMatchObject({ availableHours: 16, plannedHours: 24, individualExceeded: false });
  expect(proposalCapacity(context, candidate, parent, 0).warnings.join(" ")).toMatch(/24 h.*16 h/);
});
it("counts personal leave and warns separately when the candidate itself exceeds capacity", () => {
  const candidate = { estimateHours: 12, plannedStartDate: "2026-11-30", plannedFinishDate: "2026-12-01" };
  expect(proposalCapacity({ assigneeName: "Alex", workDays: [1, 2, 3, 4, 5], hoursPerDay: 8, leaves: [{ from: "2026-12-01", to: "2026-12-01" }], includeRemainder: false, allocations: [] }, candidate, parent, 0)).toMatchObject({ availableHours: 8, plannedHours: 12, individualExceeded: true });
});
it("includes Remaining work in the first split's capacity without adding the unsplit parent again", () => {
  const candidate = { estimateHours: 3, plannedStartDate: "2026-11-30", plannedFinishDate: "2026-11-30" };
  expect(proposalCapacity({ assigneeName: "Alex", workDays: [1, 2, 3, 4, 5], hoursPerDay: 8, leaves: [], includeRemainder: true, allocations: [] }, candidate, { ...candidate, estimateHours: 8 }, 5)).toMatchObject({ availableHours: 8, plannedHours: 8 });
});
