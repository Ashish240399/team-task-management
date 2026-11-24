// @vitest-environment node
import { expect, it, vi } from "vitest";
import { Types } from "mongoose";
const m = vi.hoisted(() => ({ project: vi.fn(), item: vi.fn(), dep: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/server/models", () => ({ Project: { findById: m.project }, WorkItem: { findById: m.item, exists: async () => false }, TimeLog: {}, User: {}, Issue: {}, Submission: {}, Dependency: { findById: m.dep }, Settings: {} }));
vi.mock("@/server/auth", () => ({ UserError: class extends Error {} }));
vi.mock("@/server/audit", () => ({ audit: vi.fn(), activity: vi.fn(), notify: vi.fn() }));
import { assertCanViewItem, startTimer, finishTesting, completeWork, actOnDependency } from "./work";
import type { CurrentUser } from "./auth";
const member = { id: new Types.ObjectId().toString(), roles: ["member"], isAdmin: false, isQa: false } as CurrentUser;
it("checks item ownership even when the developer is a project member", async () => {
  m.project.mockReturnValue({ lean: async () => ({ memberIds: [member.id] }) });
  await expect(assertCanViewItem(member, { projectId: "p", assigneeId: new Types.ObjectId() })).rejects.toThrow(/access/i);
  await expect(assertCanViewItem(member, { projectId: "p", assigneeId: new Types.ObjectId(member.id) })).resolves.toBeDefined();
});
it("does not give QA access to projects they do not belong to", async () => {
  m.project.mockReturnValue({ lean: async () => ({ memberIds: [] }) });
  await expect(assertCanViewItem({ ...member, roles: ["qa"], isQa: true }, { projectId: "p", assigneeId: new Types.ObjectId() })).rejects.toThrow(/access/i);
});
it("does not reveal proposal state when another developer starts a hidden task", async () => {
  m.project.mockReturnValue({ lean: async () => ({ memberIds: [member.id] }) });
  m.item.mockResolvedValue({ projectId: "p", assigneeId: new Types.ObjectId(), isProposed: true });
  await expect(startTimer(member, new Types.ObjectId().toString())).rejects.toThrow(/access/i);
});
it("revokes completion and testing when project membership is removed", async () => {
  m.project.mockReturnValue({ lean: async () => ({ memberIds: [] }) });
  m.item.mockResolvedValue({ projectId: "p", assigneeId: new Types.ObjectId(member.id), qaUserId: new Types.ObjectId(member.id), branch: "feature/a" });
  await expect(completeWork(member, new Types.ObjectId().toString(), { commits: [], qaReady: true })).rejects.toThrow(/access/i);
  await expect(finishTesting({ ...member, roles: ["qa"], isQa: true }, new Types.ObjectId().toString())).rejects.toThrow(/access/i);
});
it("revokes dependency actions when the historical provider leaves the project", async () => {
  m.project.mockReturnValue({ lean: async () => ({ memberIds: [] }) });
  m.dep.mockResolvedValue({ projectId: "p", providerId: new Types.ObjectId(member.id), requesterId: new Types.ObjectId(), status: "open", events: [], save: async () => {} });
  await expect(actOnDependency(member, new Types.ObjectId().toString(), "acknowledge")).rejects.toThrow(/access/i);
});
