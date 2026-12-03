// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";

const lean = <T,>(v: T) => ({ lean: async () => v, sort: () => ({ lean: async () => v }) });
const m = vi.hoisted(() => ({ notify: vi.fn(), activity: vi.fn(), userFind: vi.fn(), item: vi.fn(), issues: vi.fn(), subs: vi.fn(), project: vi.fn(), waiting: vi.fn(), subCreate: vi.fn(), subUpdate: vi.fn(), audit: vi.fn(), running: vi.fn(), logCreate: vi.fn(), issueCreate: vi.fn(), issueById: vi.fn(), issueLast: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("./auth", () => ({ UserError: class extends Error {} }));
vi.mock("./audit", () => ({ activity: m.activity, audit: m.audit, notify: m.notify }));
vi.mock("./models", () => ({
  User: { find: m.userFind },
  WorkItem: { findById: m.item, find: m.waiting, exists: async () => null },
  Issue: { find: m.issues, create: m.issueCreate, findById: m.issueById, findOne: m.issueLast },
  Submission: { find: m.subs, create: m.subCreate, updateOne: m.subUpdate },
  Project: { findById: (...args: unknown[]) => { const q = m.project(...args); return { lean: async () => ({ status: "active", startDate: new Date("2026-01-01"), ...await q.lean() }) }; } },
  Sprint: { findById: () => lean({ projectId: "64b000000000000000000002", startDate: "2026-01-01" }) },
  TimeLog: {
    find: (filter: { endedAt?: null }) => {
      if (filter.endedAt !== null) return lean([]);
      const logs = m.running().then((log: unknown) => log ? [log] : []);
      return Object.assign(logs, { sort: () => logs });
    },
    findOne: m.running, create: m.logCreate,
  },
  Settings: { findOne: () => lean(null) },
  Dependency: {},
}));

import { completeWork, notifyWaitingQa, startQa, startTimer, finishTesting, assertActiveQaTimer, stopRunning } from "./work";
import { createIssue, actOnIssue } from "./issues";

const dev = { id: new Types.ObjectId().toString(), name: "Dev", roles: ["member"], isAdmin: false, isQa: false };
const adminId = new Types.ObjectId().toString();
const qaId = new Types.ObjectId().toString();

function item() {
  return { _id: new Types.ObjectId(), id: "w", projectId: new Types.ObjectId("64b000000000000000000002"), sprintId: "64b000000000000000000003", title: "Signup", status: "in_progress", assigneeId: new Types.ObjectId(dev.id), submissionCount: 0, qaCycles: 0, parentId: null, branch: "feature/signup", save: vi.fn() };
}
const commit = { url: "https://github.com/acme/web/commit/a1b2c3d4e5", description: "Signup form" };

beforeEach(() => {
  vi.clearAllMocks();
  m.issues.mockReturnValue(lean([]));
  m.running.mockResolvedValue(null);
  m.subs.mockReturnValue(lean([]));
  m.project.mockReturnValue(lean({ name: "Alpha", memberIds: [dev.id] }));
});

it.each([true, false])("completes work without commits with QA ready set to %s", async (qaReady) => {
  const task = item();
  m.item.mockResolvedValue(task);
  m.userFind.mockImplementation((q: { roles: string }) => lean(q.roles === "qa" ? [{ _id: qaId }] : [{ _id: adminId }]));
  await completeWork(dev as never, String(task._id), { commits: [], qaReady });
  expect(task.status).toBe(qaReady ? "ready_for_qa" : "done");
  expect(task.submissionCount).toBe(1);
  expect(m.subCreate).toHaveBeenCalledWith(expect.objectContaining({ commits: [], qaRequired: qaReady }));
});

describe("BUG-41: items sent to QA with no QA tester on the project", () => {
  it("tells the admin and returns a warning for the submitter", async () => {
    m.item.mockResolvedValue(item());
    m.userFind.mockImplementation((q: { roles: string }) => lean(q.roles === "admin" ? [{ _id: adminId }] : []));
    const r = await completeWork(dev as never, new Types.ObjectId().toString(), { commits: [commit], qaReady: true });
    expect(r).toEqual({ noQaTester: true });
    const adminCall = m.notify.mock.calls.find((c) => c[0].includes(adminId));
    expect(adminCall?.[1].text).toMatch(/has no QA tester/);
  });

  it("still notifies the admin when the admin is the one submitting", async () => {
    m.item.mockResolvedValue(item());
    m.userFind.mockImplementation((q: { roles: string }) => lean(q.roles === "admin" ? [{ _id: adminId }] : []));
    const admin = { id: adminId, name: "Admin", roles: ["admin"], isAdmin: true, isQa: false };
    await completeWork(admin as never, new Types.ObjectId().toString(), { commits: [commit], qaReady: true });
    expect(m.notify.mock.calls.some((c) => c[0].includes(adminId) && /no QA tester/.test(c[1].text) && c[2] === undefined)).toBe(true);
  });

  it("notifies the project's QA tester normally", async () => {
    m.item.mockResolvedValue(item());
    m.userFind.mockImplementation((q: { roles: string }) => lean(q.roles === "qa" ? [{ _id: qaId }] : [{ _id: adminId }]));
    const r = await completeWork(dev as never, new Types.ObjectId().toString(), { commits: [commit], qaReady: true });
    expect(r).toEqual({ noQaTester: false });
    // BUG-16: submissions are in the audit log.
    expect(m.audit).toHaveBeenCalledWith(dev.id, "submission", "w", "submit", { status: "in_progress" }, expect.objectContaining({ status: "ready_for_qa", number: 1, qaRequired: true }));
    expect(m.notify.mock.calls.some((c) => c[0].includes(qaId) && c[1].type === "ready_for_qa")).toBe(true);
  });

  it("a QA tester added later hears about items already waiting", async () => {
    const w = { _id: new Types.ObjectId(), projectId: new Types.ObjectId(), title: "Signup", submissionCount: 1 };
    m.userFind.mockReturnValue(lean([{ _id: qaId }]));
    m.waiting.mockReturnValue(lean([w]));
    m.subs.mockReturnValue(lean([{ workItemId: w._id, developerId: dev.id }]));
    await notifyWaitingQa(w.projectId, [qaId]);
    expect(m.notify).toHaveBeenCalledWith([qaId], expect.objectContaining({ type: "ready_for_qa" }));
  });
});

describe("BUG-03: a QA-failed item can't skip QA", () => {
  it("refuses No QA needed after a QA cycle", async () => {
    m.item.mockResolvedValue({ ...item(), qaCycles: 1, submissionCount: 1 });
    await expect(completeWork(dev as never, new Types.ObjectId().toString(), { commits: [commit], fixDescription: "fixed", qaReady: false })).rejects.toThrow(/go back to QA/);
  });
});
it("prevents QA from changing development status on a legacy assignment", async () => {
  const qa = { id: qaId, name: "QA", roles: ["qa"], isAdmin: false, isQa: true };
  m.project.mockReturnValue(lean({ memberIds: [qaId] }));
  const task = { ...item(), assigneeId: new Types.ObjectId(qaId), status: "todo" };
  m.item.mockResolvedValue(task);
  await expect(startTimer(qa as never, new Types.ObjectId().toString())).rejects.toThrow(/assignee|developer/i);
  expect(task.save).not.toHaveBeenCalled();
});
it("does not let QA start testing before developer submission", async () => {
  const qa = { id: qaId, name: "QA", roles: ["qa"], isAdmin: false, isQa: true };
  m.project.mockReturnValue(lean({ memberIds: [qaId] }));
  const task = item(); m.item.mockResolvedValue(task);
  await expect(startQa(qa as never, new Types.ObjectId().toString())).rejects.toThrow();
  expect(task.save).not.toHaveBeenCalled();
});
it("requires the active QA timer before finishing a testing round", async () => {
  const qa = { id: qaId, name: "QA", roles: ["qa"], isAdmin: false, isQa: true };
  m.project.mockReturnValue(lean({ memberIds: [qaId] }));
  const task = { ...item(), status: "in_qa", qaUserId: new Types.ObjectId(qaId), submissionCount: 1 };
  m.item.mockResolvedValue(task);
  await expect(finishTesting(qa as never, new Types.ObjectId().toString())).rejects.toThrow(/timer/i);
  expect(task.save).not.toHaveBeenCalled();
});
it("accepts only the live QA timer on this task and submission", async () => {
  const qa = { id: qaId, name: "QA", roles: ["qa"], isAdmin: false, isQa: true };
  const task = { ...item(), status: "in_qa", qaUserId: new Types.ObjectId(qaId), submissionCount: 2 };
  const log = { workItemId: task._id, startedAt: new Date(), kind: "qa", submissionNumber: 2 };
  m.running.mockResolvedValue(log);
  expect(await assertActiveQaTimer(qa as never, task)).toBe(log);
  for (const wrong of [{ ...log, kind: "dev" }, { ...log, submissionNumber: 1 }, { ...log, workItemId: new Types.ObjectId() }]) {
    m.running.mockResolvedValue(wrong);
    await expect(assertActiveQaTimer(qa as never, task)).rejects.toThrow(/timer/);
  }
});
it("runs the timed bug, developer fix, resubmission and QA pass loop", async () => {
  const qa = { id: qaId, name: "QA", roles: ["qa"], isAdmin: false, isQa: true };
  const task = item();
  const submissions: { workItemId: Types.ObjectId; number: number; developerId: string; commits: unknown[]; qa: { result: string } }[] = [];
  const bugs: { id: string; _id: Types.ObjectId; workItemId: Types.ObjectId; number: number; status: string; title: string; createdBy: string; events: { status: string; by: string }[]; save: () => Promise<void> }[] = [];
  m.item.mockResolvedValue(task);
  m.project.mockReturnValue(lean({ memberIds: [dev.id, qaId], name: "Alpha" }));
  m.userFind.mockImplementation((filter) => lean(filter.roles === "qa" ? [{ _id: qaId }] : [{ _id: adminId }]));
  m.issues.mockImplementation(() => lean(bugs));
  m.subs.mockImplementation(() => lean(submissions));
  m.subCreate.mockImplementation(async (data) => { submissions.push(data); return data; });
  m.subUpdate.mockImplementation(async (filter, update) => Object.assign(submissions.find((submission) => submission.number === filter.number)!, update));
  m.logCreate.mockImplementation(async (data) => {
    const log = { ...data, endedAt: null, durationMin: 0, save: async () => { if (log.endedAt) m.running.mockResolvedValue(null); }, toObject: () => ({ ...data }) };
    m.running.mockResolvedValue(log);
    return log;
  });
  m.issueLast.mockImplementation(() => lean(bugs.at(-1) ?? null));
  m.issueCreate.mockImplementation(async (data) => {
    const id = new Types.ObjectId(); const bug = { ...data, _id: id, id: String(id), status: "open", save: async () => {} };
    bugs.push(bug); return bug;
  });
  m.issueById.mockImplementation(async () => bugs[0]);

  await completeWork(dev as never, task._id.toString(), { commits: [commit], qaReady: true });
  expect(task.status).toBe("ready_for_qa");
  await startQa(qa as never, task._id.toString());
  expect(m.logCreate).toHaveBeenLastCalledWith(expect.objectContaining({ kind: "qa", submissionNumber: 1, userId: qaId }));
  await createIssue(qa as never, task._id.toString(), { title: "Invalid input crashes", description: "Enter an invalid email", severity: "high" });
  expect(bugs).toHaveLength(1);
  await expect(actOnIssue(dev as never, bugs[0].id, "fix", "Added validation")).rejects.toThrow(/rework/);
  await stopRunning(qa as never, "Break");
  await expect(finishTesting(qa as never, task._id.toString())).rejects.toThrow(/timer/);
  await expect(createIssue(qa as never, task._id.toString(), { title: "Another issue", description: "Paused", severity: "low" })).rejects.toThrow(/timer/);
  await startTimer(qa as never, task._id.toString());
  expect(await finishTesting(qa as never, task._id.toString())).toEqual({ clean: false });
  expect(task.status).toBe("qa_failed");
  expect(submissions[0].qa.result).toBe("fail");

  await startTimer(dev as never, task._id.toString());
  await actOnIssue(dev as never, bugs[0].id, "fix", "Added email validation");
  expect(bugs[0].status).toBe("fixed");
  await completeWork(dev as never, task._id.toString(), { commits: [{ ...commit, url: "https://github.com/acme/web/commit/b1b2c3d4e5" }], fixDescription: "Added email validation", qaReady: true });
  expect(task.submissionCount).toBe(2);
  await expect(actOnIssue(qa as never, bugs[0].id, "verify")).rejects.toThrow(/timer/);
  await startQa(qa as never, task._id.toString());
  // QA marking the last issue Done passes the round by itself — no separate Finish testing.
  expect(await actOnIssue(qa as never, bugs[0].id, "verify")).toEqual({ passed: true });
  expect(task.status).toBe("ready_for_prod");
  expect(submissions[1].qa.result).toBe("pass");
  expect(m.notify.mock.calls.some((call) => call[0].includes(dev.id) && call[1].type === "qa_failed")).toBe(true);
});

describe("BUG-01: whoever submitted the work can't QA it", () => {
  it("blocks the admin who submitted on someone else's task", async () => {
    const admin = { id: adminId, name: "Admin", roles: ["admin"], isAdmin: true, isQa: false };
    const it_ = { ...item(), status: "ready_for_qa", submissionCount: 1 };
    m.item.mockResolvedValue(it_);
    m.project.mockReturnValue(lean({ memberIds: [] }));
    m.subs.mockReturnValue(lean([{ workItemId: it_._id, developerId: adminId }]));
    await expect(startQa(admin as never, new Types.ObjectId().toString())).rejects.toThrow(/you developed/);
  });
});

describe("tasks started before branches were required", () => {
  beforeEach(() => m.userFind.mockReturnValue(lean([{ _id: qaId }])));

  it("can't be submitted without a branch", async () => {
    const it_ = { ...item(), branch: null };
    m.item.mockResolvedValue(it_);
    await expect(completeWork(dev as never, new Types.ObjectId().toString(), { commits: [commit], qaReady: true })).rejects.toThrow(/branch/);
    expect(m.subCreate).not.toHaveBeenCalled();
  });

  it("records the branch given with the submission, audited", async () => {
    const it_ = { ...item(), branch: null };
    m.item.mockResolvedValue(it_);
    await completeWork(dev as never, new Types.ObjectId().toString(), { commits: [commit], qaReady: true, branch: "feature/old-task" });
    expect(it_.branch).toBe("feature/old-task");
    expect(m.subCreate).toHaveBeenCalled();
    expect(m.audit).toHaveBeenCalledWith(dev.id, "workItem", "w", "set_branch", { branch: null }, { branch: "feature/old-task" });
  });

  it("doesn't ask again when the task already has a branch", async () => {
    m.item.mockResolvedValue(item());
    await completeWork(dev as never, new Types.ObjectId().toString(), { commits: [commit], qaReady: true });
    expect(m.audit.mock.calls.some((c) => c[3] === "set_branch")).toBe(false);
  });
});
