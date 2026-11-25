// @vitest-environment node
import { expect, it, vi } from "vitest";
import { Types } from "mongoose";
const m = vi.hoisted(() => ({ proposed: [] as Record<string, unknown>[], users: [] as Record<string, unknown>[], projects: [] as Record<string, unknown>[], sprints: [] as Record<string, unknown>[] }));
vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({ connectDb: vi.fn() }));
vi.mock("./models", () => {
  const query = (rows: unknown[]) => ({ lean: async () => rows, sort: () => ({ lean: async () => rows }) });
  return {
    WorkItem: { find: (filter: { isProposed?: boolean }) => query(filter.isProposed ? m.proposed : []) },
    User: { find: () => query(m.users) }, Project: { find: () => query(m.projects) }, Sprint: { find: () => query(m.sprints) },
    TimeLog: { find: () => query([]) }, TimeCorrection: { find: () => query([]) }, Leave: {}, Dependency: {}, Submission: {}, Issue: {}, AuditLog: {}, Baseline: {}, ChangeRequest: {}, Settings: {},
  };
});
import { approvals } from "./insights";
import { proposalContext } from "./proposals";
it("shows a parentless task proposal in approvals with its project and sprint", async () => {
  const dev = new Types.ObjectId(), project = new Types.ObjectId(), sprint = new Types.ObjectId();
  m.users = [{ _id: dev, name: "Developer" }]; m.projects = [{ _id: project, name: "Search project" }];
  m.sprints = [{ _id: sprint, name: "Sprint 1", workingDates: ["2026-11-30"] }];
  m.proposed = [{ _id: new Types.ObjectId(), projectId: project, sprintId: sprint, parentId: null, assigneeId: dev, proposedBy: dev, title: "Build search", description: "Search results", estimateHours: 4 }];
  const result = await approvals();
  expect(result.proposed).toEqual([expect.objectContaining({ title: "Build search", projectName: "Search project", sprintName: "Sprint 1", user: "Developer", parent: "" })]);
  expect(await proposalContext(null, dev)).toEqual({});
});
