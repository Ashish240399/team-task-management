// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ project: { _id: "project", status: "active", startDate: new Date("2026-11-30") }, sprint: { projectId: "project", startDate: "2026-12-02" } as { projectId: string; startDate: string } | null }));
vi.mock("server-only", () => ({}));
vi.mock("./auth", () => ({ UserError: class extends Error {} }));
vi.mock("./models", () => ({ Project: { findById: () => ({ lean: async () => m.project }) }, Sprint: { findById: () => ({ lean: async () => m.sprint }) }, Settings: { findOne: () => ({ lean: async () => ({ timezone: "Asia/Kolkata" }) }) } }));
import { assertExecution, executionReason } from "./execution";
const item = { projectId: "project", sprintId: "sprint", isProposed: false };
beforeEach(() => { m.project.status = "active"; m.sprint = { projectId: "project", startDate: "2026-12-02" }; });
it("uses local midnight rather than UTC midnight to unlock sprint work", async () => {
  expect(await executionReason(item, new Date("2026-12-01T18:29:59Z"))).toMatch(/Sprint starts/);
  expect(await executionReason(item, new Date("2026-12-01T18:30:00Z"))).toBeNull();
});
it("rejects missing or foreign sprint membership", async () => {
  m.sprint = { projectId: "other", startDate: "2026-12-02" };
  await expect(assertExecution(item, new Date("2026-12-03"))).rejects.toThrow(/sprint/i);
  m.sprint = null;
  await expect(assertExecution(item, new Date("2026-12-03"))).rejects.toThrow(/sprint/i);
});
it("checks dates for backdated manual work as well as today's eligibility", async () => {
  await expect(assertExecution(item, new Date("2026-12-01T09:00:00Z"))).rejects.toThrow(/Sprint starts/);
});
