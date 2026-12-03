// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ issue: vi.fn(), item: vi.fn(), setStatus: vi.fn(), subject: vi.fn(), notify: vi.fn(), activity: vi.fn(), timer: vi.fn(), finish: vi.fn(), create: vi.fn(), statuses: ["open"] as string[], projectStatus: "active" }));
vi.mock("server-only", () => ({}));
vi.mock("./models", () => ({ Issue: { findById: m.issue, findOne: () => ({ sort: () => ({ lean: async () => ({ number: 4 }) }) }), create: m.create, find: () => ({ lean: async () => m.statuses.map((status) => ({ status })) }) }, User: {}, Project: { findById: () => ({ lean: async () => ({ status: m.projectStatus, startDate: new Date("2026-01-01") }) }) }, Sprint: { findById: () => ({ lean: async () => ({ projectId: "project", startDate: "2026-01-01" }) }) }, Settings: { findOne: () => ({ lean: async () => null }) } }));
vi.mock("./auth", () => ({ UserError: class extends Error {} }));
vi.mock("./audit", () => ({ activity: m.activity, audit: vi.fn(), notify: m.notify }));
vi.mock("./work", () => ({ assertCanViewItem: vi.fn(), loadItem: m.item, qaSubject: m.subject, setItemStatus: m.setStatus, assertActiveQaTimer: m.timer, finishTesting: m.finish }));

import { Types } from "mongoose";
import { actOnIssue, createIssue } from "./issues";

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

beforeEach(() => { vi.clearAllMocks(); m.projectStatus = "active"; m.statuses = ["open"]; m.finish.mockResolvedValue({ clean: true }); m.timer.mockResolvedValue({ kind: "qa" }); });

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
    await expect(actOnIssue(qa as never, ISSUE, "verify")).resolves.toEqual({ passed: false });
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
  await expect(actOnIssue(developer as never, ISSUE, "fix", "Added validation")).resolves.toEqual({ passed: false });
  expect(issue.status).toBe("fixed");
  m.timer.mockRejectedValueOnce(new Error("Start the QA timer after resubmission."));
  await expect(actOnIssue(qa as never, ISSUE, "verify")).rejects.toThrow(/resubmission/);
  item.status = "in_qa";
  await expect(actOnIssue(qa as never, ISSUE, "verify")).resolves.toEqual({ passed: false });
  expect(issue.status).toBe("verified");
});

it.each(["fix", "verify"] as const)("blocks issue %s before recording work on an On hold project", async (action) => {
  const { issue } = setup("in_qa", [{ status: "fixed", by: ids.dev.toString() }]);
  if (action === "fix") issue.status = "open";
  m.projectStatus = "on_hold";
  await expect(actOnIssue(admin as never, ISSUE, action, "Fixed validation")).rejects.toThrow(/Active/);
  expect(issue.save).not.toHaveBeenCalled();
});

describe("QA Done auto-passes the round", () => {
  it("Done on the last outstanding issue passes the task", async () => {
    const { item } = setup("in_qa", [{ status: "open", by: ids.qa }, { status: "fixed", by: ids.dev.toString() }]);
    m.statuses = ["verified"];
    await expect(actOnIssue(qa as never, ISSUE, "verify")).resolves.toEqual({ passed: true });
    expect(m.finish).toHaveBeenCalledWith(qa, item._id.toString());
  });
  it("Done leaves the task in QA while other fixes await retest", async () => {
    setup("in_qa", [{ status: "fixed", by: ids.dev.toString() }]);
    m.statuses = ["verified", "fixed"];
    await expect(actOnIssue(qa as never, ISSUE, "verify")).resolves.toEqual({ passed: false });
    expect(m.finish).not.toHaveBeenCalled();
  });
  it("Done leaves the task in QA while issues are open", async () => {
    setup("in_qa", [{ status: "fixed", by: ids.dev.toString() }]);
    m.statuses = ["verified", "open"];
    await actOnIssue(qa as never, ISSUE, "verify");
    expect(m.finish).not.toHaveBeenCalled();
  });
  it("Not a bug never auto-passes", async () => {
    setup("in_qa", [{ status: "fixed", by: ids.dev.toString() }]);
    m.statuses = ["not_a_bug"];
    await actOnIssue(qa as never, ISSUE, "notABug", "works as designed");
    expect(m.finish).not.toHaveBeenCalled();
  });
  it("Done outside in_qa doesn't finish a round", async () => {
    setup("ready_for_prod", [{ status: "fixed", by: ids.dev.toString() }]);
    m.statuses = ["verified"];
    await actOnIssue(qa as never, ISSUE, "verify");
    expect(m.finish).not.toHaveBeenCalled();
  });
});

describe("QA logs extra issues on a task they sent back", () => {
  const bug = { title: "Footer overlaps", description: "On mobile", severity: "medium" as const };
  function sentBack(status: string, qaCycles: number, qaUserId = ids.qa) {
    const item = { id: "w", _id: new Types.ObjectId(), projectId: "project", sprintId: "sprint", title: "Task", status, qaCycles, assigneeId: ids.dev, qaUserId: new Types.ObjectId(qaUserId) };
    m.item.mockResolvedValue(item);
    m.subject.mockResolvedValue({ assigneeId: ids.dev.toString(), developerIds: [ids.dev.toString()] });
    return item;
  }
  it("the tester can log an extra issue on a task they sent back", async () => {
    sentBack("qa_failed", 0);
    await expect(createIssue(qa as never, "w", bug)).resolves.toBe(5);
    expect(m.timer).not.toHaveBeenCalled();
    expect(m.setStatus).not.toHaveBeenCalled();
    expect(m.create).toHaveBeenCalled();
    expect(m.notify).toHaveBeenCalledWith([ids.dev.toString()], expect.objectContaining({ type: "issue", text: expect.stringContaining("Another issue") }), ids.qa);
  });
  it("works while the developer is reworking it", async () => {
    sentBack("in_progress", 1);
    await expect(createIssue(qa as never, "w", bug)).resolves.toBe(5);
  });
  it("another QA can't log on a task someone else sent back", async () => {
    sentBack("qa_failed", 0, new Types.ObjectId().toString());
    await expect(createIssue(qa as never, "w", bug)).rejects.toThrow(/tested this task/);
    expect(m.create).not.toHaveBeenCalled();
  });
  it("can't log on a first-time in-progress task", async () => {
    sentBack("in_progress", 0);
    await expect(createIssue(qa as never, "w", bug)).rejects.toThrow(/Log issues while testing/);
  });
});
