// @vitest-environment node
import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { resolveImportRows, type ImportSnapshot } from "./context";
import type { ImportRow } from "@/lib/task-import";
const projectId = "aaaaaaaaaaaaaaaaaaaaaaaa", sprintId = "bbbbbbbbbbbbbbbbbbbbbbbb", userId = "cccccccccccccccccccccccc";
const row: ImportRow = { row: 2, title: "Login", sprint: "Sprint 1", assigneeUsername: "dev", estimateHours: 2, plannedStartDate: "2026-11-30", plannedFinishDate: "2026-11-30", description: "", priority: "medium", qaRequired: true, origin: "original" };
const snapshot = (): ImportSnapshot => ({ project: { id: projectId, name: "Demo", status: "planning", archived: false, memberIds: [userId] }, sprints: [{ id: sprintId, name: "Sprint 1" }], users: [{ id: userId, username: "dev", name: "Dev", roles: ["member"], isActive: true }], existing: [] });
it("imports unassigned tasks even when the project has no developers yet", () => {
  const s = snapshot(); s.users = []; s.project.memberIds = [];
  expect(resolveImportRows([{ ...row, assigneeUsername: "" }], s)[0]).toMatchObject({ assigneeUsername: "", input: { assigneeId: null } });
});
it("resolves project-local sprint names and developer usernames to IDs", () => {
  expect(resolveImportRows([row], snapshot())).toEqual([{ row: 2, sprint: "Sprint 1", assigneeUsername: "dev", input: { title: "Login", description: "", priority: "medium", qaRequired: true, origin: "original", assigneeId: userId, sprintId, estimateHours: 2, plannedStartDate: "2026-11-30", plannedFinishDate: "2026-11-30", rescheduleSubtasks: false } }]);
});
it.each(["inactive", "qa", "nonmember", "missing", "ambiguous"])("rejects an %s assignee with Excel row guidance", kind => {
  const s = snapshot(); if (kind === "inactive") s.users[0].isActive = false; if (kind === "qa") s.users[0].roles = ["qa"]; if (kind === "nonmember") s.project.memberIds = []; if (kind === "missing") s.users = []; if (kind === "ambiguous") s.users.push({ ...s.users[0], id: "dddddddddddddddddddddddd" });
  expect(() => resolveImportRows([row], s)).toThrow(/row 2.*assignee/i);
});
it("rejects unknown and ambiguous sprint names", () => {
  const s = snapshot(); expect(() => resolveImportRows([{ ...row, sprint: "Other" }], s)).toThrow(/row 2.*sprint/i);
  s.sprints.push({ id: "eeeeeeeeeeeeeeeeeeeeeeee", name: "Sprint 1" }); expect(() => resolveImportRows([row], s)).toThrow(/row 2.*sprint/i);
});
it("rejects existing or intra-batch duplicate titles within the sprint without overwriting", () => {
  const s = snapshot(); s.existing = [{ sprintId, title: " LOGIN " }]; expect(() => resolveImportRows([row], s)).toThrow(/row 2.*already exists/i);
  s.existing = []; expect(() => resolveImportRows([row, { ...row, row: 3 }], s)).toThrow(/row 3.*duplicate/i);
});
it.each(["completed", "cancelled", "archived"])("rejects importing into a %s project", kind => {
  const s = snapshot(); if (kind === "archived") s.project.archived = true; else s.project.status = kind;
  expect(() => resolveImportRows([row], s)).toThrow(/live project/i);
});
