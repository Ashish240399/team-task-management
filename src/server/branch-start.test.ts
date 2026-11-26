// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";

const lean = <T,>(v: T) => ({ lean: async () => v, sort: () => ({ lean: async () => v }) });
const ids = vi.hoisted(() => ({ dev: "64b000000000000000000001", other: "64b000000000000000000002" }));
const m = vi.hoisted(() => ({ item: vi.fn(), logCreate: vi.fn(), activity: vi.fn(), audit: vi.fn(), schedule: vi.fn() }));
vi.mock("./sprints", () => ({ validateItemSchedule: m.schedule }));
vi.mock("server-only", () => ({}));
vi.mock("./auth", () => ({ UserError: class extends Error {} }));
vi.mock("./audit", () => ({ activity: m.activity, audit: m.audit, notify: vi.fn() }));
vi.mock("./models", () => ({
  User: { find: () => lean([]) },
  WorkItem: { findById: m.item, find: () => lean([]), exists: async () => null, updateOne: async () => null },
  Issue: { find: () => lean([]) },
  Submission: { find: () => lean([]) },
  Project: { findById: () => lean({ status: "active", startDate: new Date("2026-01-01"), memberIds: [ids.dev, ids.other] }) },
  Sprint: { findById: () => lean({ projectId: "64b000000000000000000002", startDate: "2026-01-01" }) },
  TimeLog: { find: () => lean([]), findOne: async () => null, create: m.logCreate },
  Settings: { findOne: () => lean(null) },
  Dependency: {},
}));

import { setBranch, startTimer } from "./work";

const dev = { id: ids.dev, name: "Dev", roles: ["member"], isAdmin: false, isQa: false };
const other = { id: ids.other, name: "Other", roles: ["member"], isAdmin: false, isQa: false };

function item(extra: Record<string, unknown> = {}) {
  return { _id: new Types.ObjectId(), id: "w", projectId: new Types.ObjectId("64b000000000000000000002"), sprintId: "64b000000000000000000003", title: "Signup", status: "todo", assigneeId: new Types.ObjectId(dev.id), submissionCount: 0, qaCycles: 0, parentId: null, branch: null, save: vi.fn(), ...extra };
}
const id = () => new Types.ObjectId().toString();

beforeEach(() => { vi.clearAllMocks(); m.schedule.mockResolvedValue({}); });

describe("taking unassigned work", () => {
  it("assigns the task to the developer who starts it", async () => {
    const task = item({ assigneeId: null }); m.item.mockResolvedValue(task);
    await expect(startTimer(other as never, id(), false, "feature/claim")).resolves.toEqual({ needsConfirm: false });
    expect(String(task.assigneeId)).toBe(other.id);
    expect(task.status).toBe("in_progress");
    expect(m.schedule).toHaveBeenCalledWith(task.projectId, expect.objectContaining({ assigneeId: other.id }));
    expect(m.audit).toHaveBeenCalledWith(other.id, "workItem", task.id, "assign", { assigneeId: null }, { assigneeId: other.id });
    await expect(startTimer(dev as never, id(), false, "feature/claim")).rejects.toThrow(/access/i);
  });
  it("keeps work unassigned while a branch is requested", async () => {
    const task = item({ assigneeId: null }); m.item.mockResolvedValue(task);
    expect(await startTimer(dev as never, id())).toMatchObject({ needsBranch: true });
    expect(task.assigneeId).toBeNull(); expect(m.logCreate).not.toHaveBeenCalled();
  });
  it("rejects pickup by someone outside the project", async () => {
    m.item.mockResolvedValue(item({ assigneeId: null }));
    await expect(startTimer({ ...dev, id: id() } as never, id(), false, "feature/claim")).rejects.toThrow(/access/i);
    expect(m.logCreate).not.toHaveBeenCalled();
  });
  it("keeps work unassigned when capacity validation fails", async () => {
    const task = item({ assigneeId: null }); m.item.mockResolvedValue(task);
    m.schedule.mockRejectedValueOnce(new Error("Insufficient capacity"));
    await expect(startTimer(dev as never, id(), false, "feature/claim")).rejects.toThrow(/capacity/i);
    expect(task.assigneeId).toBeNull(); expect(m.logCreate).not.toHaveBeenCalled();
  });
  it("rejects development pickup by QA-only members", async () => {
    m.item.mockResolvedValue(item({ assigneeId: null }));
    await expect(startTimer({ ...dev, roles: ["qa"], isQa: true } as never, id(), false, "feature/claim")).rejects.toThrow(/assignee/i);
    expect(m.logCreate).not.toHaveBeenCalled();
  });
});

describe("branch is required to start work", () => {
  it("asks for a branch and starts nothing when the item has none", async () => {
    const it_ = item();
    m.item.mockResolvedValue(it_);
    const r = await startTimer(dev as never, id());
    expect(r).toEqual({ needsConfirm: false, needsBranch: true });
    expect(m.logCreate).not.toHaveBeenCalled();
    expect(it_.status).toBe("todo");
  });

  it("starts work and records the branch when one is given", async () => {
    const it_ = item();
    m.item.mockResolvedValue(it_);
    const r = await startTimer(dev as never, id(), false, " feature/signup ");
    expect(r).toEqual({ needsConfirm: false });
    expect(it_.branch).toBe("feature/signup");
    expect(it_.status).toBe("in_progress");
    expect(it_.save).toHaveBeenCalled();
    expect(m.logCreate).toHaveBeenCalled();
    expect(m.audit).toHaveBeenCalledWith(dev.id, "workItem", "w", "set_branch", { branch: null }, { branch: "feature/signup" });
  });

  it("rejects an invalid branch name", async () => {
    m.item.mockResolvedValue(item());
    await expect(startTimer(dev as never, id(), false, "my branch")).rejects.toThrow(/valid git branch/);
    expect(m.logCreate).not.toHaveBeenCalled();
  });

  it("resumes without asking again once a branch is recorded", async () => {
    m.item.mockResolvedValue(item({ status: "paused", branch: "feature/signup" }));
    const r = await startTimer(dev as never, id());
    expect(r).toEqual({ needsConfirm: false });
    expect(m.logCreate).toHaveBeenCalled();
    expect(m.audit.mock.calls.some((c) => c[3] === "set_branch")).toBe(false);
  });

  it("does not ask the QA tester for a branch", async () => {
    m.item.mockResolvedValue(item({ status: "in_qa", qaUserId: new Types.ObjectId(other.id) }));
    const r = await startTimer({ ...other, roles: ["qa"], isQa: true } as never, id());
    expect(r).toEqual({ needsConfirm: false });
  });
});

describe("setBranch", () => {
  it("lets the assignee change the branch, audited", async () => {
    const it_ = item({ branch: "feature/a" });
    m.item.mockResolvedValue(it_);
    await setBranch(dev as never, id(), "feature/b");
    expect(it_.branch).toBe("feature/b");
    expect(m.audit).toHaveBeenCalledWith(dev.id, "workItem", "w", "set_branch", { branch: "feature/a" }, { branch: "feature/b" });
  });

  it("blocks someone who isn't the assignee or admin", async () => {
    m.item.mockResolvedValue(item({ branch: "feature/a" }));
    await expect(setBranch(other as never, id(), "feature/b")).rejects.toThrow(/assignee or the admin/);
  });
});
