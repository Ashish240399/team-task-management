// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";

const lean = <T,>(v: T) => ({ lean: async () => v, sort: () => ({ lean: async () => v }) });
const m = vi.hoisted(() => ({ notify: vi.fn(), activity: vi.fn(), userFind: vi.fn(), item: vi.fn(), issues: vi.fn(), subs: vi.fn(), project: vi.fn(), waiting: vi.fn(), subCreate: vi.fn(), audit: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("./auth", () => ({ UserError: class extends Error {} }));
vi.mock("./audit", () => ({ activity: m.activity, audit: m.audit, notify: m.notify }));
vi.mock("./models", () => ({
  User: { find: m.userFind },
  WorkItem: { findById: m.item, find: m.waiting, exists: async () => null },
  Issue: { find: m.issues },
  Submission: { find: m.subs, create: m.subCreate },
  Project: { findById: (...args: unknown[]) => { const q = m.project(...args); return { lean: async () => ({ status: "active", startDate: new Date("2026-01-01"), ...await q.lean() }) }; } },
  Sprint: { findById: () => lean({ projectId: "64b000000000000000000002", startDate: "2026-01-01" }) },
  TimeLog: { find: () => lean([]), findOne: async () => null },
  Settings: { findOne: () => lean(null) },
  Dependency: {},
}));

import { completeWork, notifyWaitingQa, startQa } from "./work";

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
  m.subs.mockReturnValue(lean([]));
  m.project.mockReturnValue(lean({ name: "Alpha", memberIds: [dev.id] }));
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
