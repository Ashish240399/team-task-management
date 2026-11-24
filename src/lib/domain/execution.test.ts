import { expect, it } from "vitest";
import { executionBlock } from "./execution";
const project = { status: "active", startDate: "2026-11-30" };
const sprint = { startDate: "2026-12-02" };
it.each(["planning", "on_hold", "completed", "cancelled"])("blocks execution while the project is %s", (status) => {
  expect(executionBlock({ ...project, status }, sprint, "2026-12-03")).toMatch(/Active/);
});
it("does not let Active status bypass the project start date", () => {
  expect(executionBlock(project, sprint, "2026-11-29")).toMatch(/Project starts on 2026-11-30/);
});
it("waits for the sprint even after the project starts", () => {
  expect(executionBlock(project, sprint, "2026-12-01")).toMatch(/Sprint starts on 2026-12-02/);
});
it("unlocks on the sprint's start date without a manual release", () => {
  expect(executionBlock(project, sprint, "2026-12-02")).toBeNull();
});
it("keeps overdue work eligible and blocks proposed or missing sprint work", () => {
  expect(executionBlock(project, sprint, "2027-01-01")).toBeNull();
  expect(executionBlock(project, null, "2026-12-03")).toMatch(/sprint/i);
  expect(executionBlock(project, sprint, "2026-12-03", true)).toMatch(/approval/i);
});
