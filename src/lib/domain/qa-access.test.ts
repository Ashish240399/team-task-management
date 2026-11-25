import { expect, it } from "vitest";
import { canViewItem, canWorkOnItem } from "./permissions";
import type { CurrentUser } from "@/server/auth";

const qa = { id: "qa", roles: ["qa"], isAdmin: false, isQa: true } as CurrentUser;
it("does not grant development rights to a QA-only legacy assignee", () => {
  expect(canWorkOnItem(qa, { assigneeId: qa.id })).toBe(false);
});
it("keeps QA visibility of development tasks before submission", () => {
  expect(canViewItem(qa, { assigneeId: "dev" })).toBe(true);
});
it("preserves both capabilities for a developer with QA role", () => {
  const both = { ...qa, roles: ["member", "qa"] };
  expect(canWorkOnItem(both, { assigneeId: qa.id })).toBe(true);
  expect(canViewItem(both, { assigneeId: qa.id })).toBe(true);
  expect(canViewItem(both, { assigneeId: "dev" })).toBe(true);
});
