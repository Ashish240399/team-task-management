import { describe, it, expect } from "vitest";
import { isAdmin, isQa, canDevelop, canViewAll, isReadOnly, canViewProject, canViewItem, canWorkOnItem, canQaItem, canTakeItem } from "./permissions";

const admin = { id: "a", roles: ["admin"] };
const dev = { id: "d", roles: ["member"] };
const qa = { id: "q", roles: ["member", "qa"] };
const project = { memberIds: ["d", "q"] };

describe("permissions", () => {
  it("gives Product Managers global business visibility without admin or work privileges", () => {
    const pm = { id: "pm", roles: ["product_manager"] };
    expect(isReadOnly(pm)).toBe(true);
    expect(canViewAll(pm)).toBe(true);
    expect(isAdmin(pm)).toBe(false);
    expect(canViewProject(pm, { memberIds: [] })).toBe(true);
    expect(canViewItem(pm, { assigneeId: "other" })).toBe(true);
    expect(canDevelop(pm)).toBe(false);
    expect(canWorkOnItem(pm, { assigneeId: "pm" })).toBe(false);
    expect(canTakeItem(pm, { status: "todo" })).toBe(false);
    expect(canQaItem(pm, { assigneeId: "other" })).toBe(false);
  });
  it("keeps Product Managers read-only even with stale mixed roles", () => {
    const mixed = { id: "pm", roles: ["product_manager", "admin", "member", "qa"] };
    expect(isAdmin(mixed)).toBe(false);
    expect(isQa(mixed)).toBe(false);
    expect(canDevelop(mixed)).toBe(false);
    expect(canWorkOnItem(mixed, { assigneeId: "pm" })).toBe(false);
    expect(canQaItem(mixed, { assigneeId: "other" })).toBe(false);
  });
  it("developers can read their assignments and unassigned work while admin and QA retain visibility", () => {
    expect(canViewItem(dev, { assigneeId: "other" })).toBe(false);
    expect(canViewItem(dev, { assigneeId: null })).toBe(true);
    expect(canViewItem(dev, { assigneeId: "d" })).toBe(true);
    expect(canViewItem(admin, { assigneeId: "other" })).toBe(true);
    expect(canViewItem(qa, { assigneeId: "other" })).toBe(true);
  });
  it("allows developers to take approved unassigned todo work", () => {
    expect(canTakeItem(dev, { assigneeId: null, status: "todo" })).toBe(true);
    expect(canTakeItem(dev, { assigneeId: "other", status: "todo" })).toBe(false);
    expect(canTakeItem(dev, { assigneeId: null, status: "paused" })).toBe(false);
    expect(canTakeItem(dev, { assigneeId: null, status: "todo", isProposed: true })).toBe(false);
    expect(canTakeItem({ id: "q", roles: ["qa"] }, { status: "todo" })).toBe(false);
  });
  it("knows roles", () => {
    expect(isAdmin(admin)).toBe(true);
    expect(isAdmin(dev)).toBe(false);
    expect(isQa(qa)).toBe(true);
    expect(isQa(dev)).toBe(false);
  });
  it("PRJ-5 members see only their projects; admin sees all", () => {
    expect(canViewProject(admin, { memberIds: [] })).toBe(true);
    expect(canViewProject(dev, project)).toBe(true);
    expect(canViewProject({ id: "x", roles: ["member"] }, project)).toBe(false);
  });
  it("TSK-5 only the assignee (or admin) can act on an item", () => {
    expect(canWorkOnItem(dev, { assigneeId: "d" })).toBe(true);
    expect(canWorkOnItem(qa, { assigneeId: "d" })).toBe(false);
    expect(canWorkOnItem(admin, { assigneeId: "d" })).toBe(true);
  });
  it("WF-3 / D5 QA can't QA items they developed", () => {
    expect(canQaItem(qa, { assigneeId: "d" })).toBe(true);
    expect(canQaItem(qa, { assigneeId: "q" })).toBe(false);
    expect(canQaItem(dev, { assigneeId: "x" })).toBe(false);
    expect(canQaItem(admin, { assigneeId: "x" })).toBe(true);
  });
  it("BUG-01 whoever submitted the work can't QA it, admin included", () => {
    expect(canQaItem(admin, { assigneeId: "x", developerIds: ["a"] })).toBe(false);
    expect(canQaItem(qa, { assigneeId: "d", developerIds: ["q"] })).toBe(false);
    expect(canQaItem(qa, { assigneeId: "d", developerIds: ["d"] })).toBe(true);
    expect(canQaItem(admin, { assigneeId: "x", developerIds: ["d"] })).toBe(true);
  });
});
