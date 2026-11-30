// @vitest-environment node
import { expect, it, vi } from "vitest";
import { Types } from "mongoose";
import type { CurrentUser } from "./auth";
vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({ connectDb: vi.fn() }));
vi.mock("./models", () => ({
  Project: { find: () => query([{ _id: projectId, code: "P", name: "Project", status: "active", startDate: new Date("2026-01-01") }]) },
  Submission: { find: (filter: Record<string, unknown>) => query(filter["qa.result"] === "fail" && !filter["qa.userId"] ? [{ workItemId: failedId, qa: { reason: "Validation missing" } }] : []) },
  WorkItem: { find: (filter: { _id?: { $in: Types.ObjectId[] }; status?: string }) => query(filter._id?.$in.some(id => String(id) === String(failedId)) ? [task] : []) },
  User: { find: () => query([]), findOne: () => query({ name: "Admin" }) },
  TimeLog: { aggregate: async () => [] }, Sprint: { find: () => query([]) }, Issue: { find: () => query([]) }, Settings: { findOne: () => query(null) },
}));
import { qaHome } from "./queries";
function query<T>(value: T) { return { lean: async () => value, sort: () => query(value), limit: () => query(value) }; }
const projectId = new Types.ObjectId(), failedId = new Types.ObjectId();
const task = { _id: failedId, projectId, title: "Search", status: "qa_failed", estimateHours: 3, createdAt: new Date("2026-11-01") };
it("shows the PM recent QA failures across testers", async () => {
  const result = await qaHome({ id: String(new Types.ObjectId()), roles: ["product_manager"], isAdmin: false, isQa: false } as CurrentUser);
  expect(result.recentlyFailed).toMatchObject([{ id: String(failedId), title: "Search", reason: "Validation missing" }]);
});
