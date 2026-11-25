// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ issue: vi.fn(), item: vi.fn(), setStatus: vi.fn(), subject: vi.fn(), notify: vi.fn(), activity: vi.fn(), timer: vi.fn(), projectStatus: "active" }));
vi.mock("server-only", () => ({}));
vi.mock("./models", () => ({ Issue: { findById: m.issue }, User: {}, Project: { findById: () => ({ lean: async () => ({ status: m.projectStatus, startDate: new Date("2026-01-01") }) }) }, Sprint: { findById: () => ({ lean: async () => ({ projectId: "project", startDate: "2026-01-01" }) }) }, Settings: { findOne: () => ({ lean: async () => null }) } }));
vi.mock("./auth", () => ({ UserError: class extends Error {} }));
vi.mock("./audit", () => ({ activity: m.activity, audit: vi.fn(), notify: m.notify }));
vi.mock("./work", () => ({ assertCanViewItem: vi.fn(), loadItem: m.item, qaSubject: m.subject, setItemStatus: m.setStatus, assertActiveQaTimer: m.timer }));

import { Types } from "mongoose";
import { actOnIssue } from "./issues";

const ISSUE = new Types.ObjectId().toString();
const ids = { qa: new Types.ObjectId().toString(), admin: new Types.ObjectId().toString(), dev: new Types.ObjectId() };
const qa = { id: ids.qa, name: "QA", roles: ["qa"], isAdmin: false, isQa: true };
const admin = { id: ids.admin, name: "Admin", roles: ["admin"], isAdmin: true, isQa: false };

function setup(itemStatus: string, events: { status: string; by: string }[]) {
  const issue = { _id: new Types.ObjectId(), id: "i", number: 1, title: "Bug", status: "fixed", createdBy: new Types.ObjectId(ids.qa), workItemId: new Types.ObjectId(), events: events.map((e) => ({ kind: "status", ...e })), save: vi.fn() };
  const item = { id: "w", _id: new Types.ObjectId(), projectId: "project", sprintId: "sprint", title: "Task", status: itemStatus, assigneeId: ids.dev };
  m.issue.mockResolvedValue(issue);
  m.item.mockResolvedValue(item);
  m.subject.mockResolvedValue({ assigneeId: ids.dev.toString(), developerIds: [ids.dev.toString()] });
  return { issue, item };
}

beforeEach(() => { vi.clearAllMocks(); m.projectStatus = "active"; m.timer.mockResolvedValue({ kind: "qa" }); });

describe("issue actions (QA bug sheet)", () => {
  it("BUG-44: reopening an issue on a Done task sends it back to QA Failed", async () => {
    const { item } = setup("done", [{ status: "open", by: ids.qa }, { status: "fixed", by: ids.dev.toString() }]);
    await actOnIssue(qa as never, ISSUE, "reopen", "still broken");
    expect(m.setStatus).toHaveBeenCalledWith(item, "qa_failed");
  });

  it("BUG-44: reopening while still in QA leaves the task status alone", async () => {
    setup("in_qa", [{ status: "open", by: ids.qa }, { status: "fixed", by: ids.dev.toString() }]);
    await actOnIssue(qa as never, ISSUE, "reopen", "still broken");
    expect(m.setStatus).not.toHaveBeenCalled();
  });

  it("BUG-39: whoever marked the issue fixed can't verify it", async () => {
    setup("in_qa", [{ status: "open", by: ids.qa }, { status: "fixed", by: ids.admin }]);
    await expect(actOnIssue(admin as never, ISSUE, "verify")).rejects.toThrow(/Someone else/);
    await expect(actOnIssue(qa as never, ISSUE, "verify")).resolves.toBeUndefined();
  });
});
it.each(["verify", "reopen", "notABug"] as const)("requires a live testing timer for QA issue action %s", async (action) => {
  const { issue } = setup("in_qa", [{ status: "fixed", by: ids.dev.toString() }]);
  m.timer.mockRejectedValue(new Error("Resume the QA timer first."));
  await expect(actOnIssue(qa as never, ISSUE, action, "Retested")).rejects.toThrow(/timer/);
  expect(issue.save).not.toHaveBeenCalled();
});
it("returns work to the developer before fixes and requires a subsequent QA round", async () => {
  const { issue, item } = setup("in_qa", [{ status: "open", by: ids.qa }]);
  issue.status = "open";
  const developer = { id: ids.dev.toString(), roles: ["member"], isAdmin: false, isQa: false };
  await expect(actOnIssue(developer as never, ISSUE, "fix", "Added validation")).rejects.toThrow(/rework|QA round/);
  expect(issue.save).not.toHaveBeenCalled();
  item.status = "in_progress";
  await expect(actOnIssue(developer as never, ISSUE, "fix", "Added validation")).resolves.toBeUndefined();
  expect(issue.status).toBe("fixed");
  m.timer.mockRejectedValueOnce(new Error("Start the QA timer after resubmission."));
  await expect(actOnIssue(qa as never, ISSUE, "verify")).rejects.toThrow(/resubmission/);
  item.status = "in_qa";
  await expect(actOnIssue(qa as never, ISSUE, "verify")).resolves.toBeUndefined();
  expect(issue.status).toBe("verified");
});

it.each(["fix", "verify"] as const)("blocks issue %s before recording work on an On hold project", async (action) => {
  const { issue } = setup("in_qa", [{ status: "fixed", by: ids.dev.toString() }]);
  if (action === "fix") issue.status = "open";
  m.projectStatus = "on_hold";
  await expect(actOnIssue(admin as never, ISSUE, action, "Fixed validation")).rejects.toThrow(/Active/);
  expect(issue.save).not.toHaveBeenCalled();
});
