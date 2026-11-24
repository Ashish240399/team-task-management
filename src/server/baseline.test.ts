// @vitest-environment node
import { expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ saved: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("./models", () => ({
  Project: { findById: async () => ({ _id: "project", baselineVersion: 1, startDate: new Date("2026-11-30"), deadline: new Date("2026-12-30"), save: async () => {} }) },
  WorkItem: { find: () => ({ lean: async () => [{ _id: "child", parentId: "parent", assigneeId: "dev", estimateHours: 12, plannedStartDate: "2026-11-30", plannedFinishDate: "2026-12-02" }] }) },
  Baseline: { create: async (value: unknown) => { m.saved = value; } },
}));
import { saveBaseline } from "./baseline";
it("keeps development dates in each new baseline without replacing the previous version", async () => {
  expect(await saveBaseline("project", null)).toBe(2);
  expect(m.saved).toMatchObject({ version: 2, totalHours: 12, items: [{ id: "child", estimateHours: 12, plannedStartDate: "2026-11-30", plannedFinishDate: "2026-12-02" }] });
});
