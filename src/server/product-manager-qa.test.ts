// @vitest-environment node
import { expect, it, vi } from "vitest";
import { Types } from "mongoose";
import type { CurrentUser } from "./auth";
vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({ connectDb: vi.fn() }));
vi.mock("./models", () => ({
  Project: { find: () => query([{ _id: projectId, code: "P", name: "Project", status: "active", startDate: new Date("2026-01-01") }]) },
  Submission: { find: (filter: Record<string, unknown>) => {
    if (filter.workItemId) return query(submissions);
    return query(filter["qa.result"] === "fail" && !filter["qa.userId"] ? [{ workItemId: failedId, qa: { reason: "Validation missing" } }] : []);
  } },
  WorkItem: { find: (filter: { _id?: { $in: Types.ObjectId[] }; status?: string; qaUserId?: string }) => {
    if (filter.status === "ready_for_qa") return query([ready, otherReady]);
    if (filter.status === "in_qa") return query(!filter.qaUserId || filter.qaUserId === String(testerId) ? [testing] : []);
    return query(filter._id?.$in.some(id => String(id) === String(failedId)) ? [task] : []);
  } },
  User: { find: () => query([{ _id: testerId, name: "Reviewer" }]), findOne: () => query({ name: "Admin" }) },
  TimeLog: { aggregate: async () => [] }, Sprint: { find: () => query([]) }, Issue: { find: () => query([]) }, Settings: { findOne: () => query(null) },
}));
import { qaHome } from "./queries";
function query<T>(value: T) { return { lean: async () => value, sort: () => query(value), limit: () => query(value) }; }
const projectId = new Types.ObjectId(), failedId = new Types.ObjectId();
const task = { _id: failedId, projectId, title: "Search", status: "qa_failed", estimateHours: 3, createdAt: new Date("2026-11-01") };
const adminId = new Types.ObjectId(), testerId = new Types.ObjectId();
const ready = { ...task, _id: new Types.ObjectId(), status: "ready_for_qa" };
const otherReady = { ...ready, _id: new Types.ObjectId() };
const testing = { ...task, _id: new Types.ObjectId(), status: "in_qa", qaUserId: testerId };
const submissions = [
  { workItemId: ready._id, developerId: adminId },
  { workItemId: testing._id, developerId: adminId },
  { workItemId: otherReady._id, developerId: testerId },
];
it("shows the admin every submission and identifies who is testing their work", async () => {
  const result = await qaHome({ id: String(adminId), roles: ["admin"], isAdmin: true, isQa: false } as CurrentUser);
  expect(result.queue).toMatchObject([{ id: String(ready._id), canTest: false }, { id: String(otherReady._id), canTest: true }]);
  expect(result.inQa).toMatchObject([{ id: String(testing._id), testerName: "Reviewer", canTest: false }]);
  expect(result.recentlyFailed).toHaveLength(1);
});
it("keeps a QA tester's ready queue limited to eligible work", async () => {
  const result = await qaHome({ id: String(testerId), roles: ["qa"], isAdmin: false, isQa: true } as CurrentUser);
  expect(result.queue).toMatchObject([{ id: String(ready._id), canTest: true }]);
  expect(result.inQa).toMatchObject([{ id: String(testing._id), canTest: true }]);
  expect(result.recentlyFailed).toHaveLength(0);
});
it("shows the PM recent QA failures across testers", async () => {
  const result = await qaHome({ id: String(new Types.ObjectId()), roles: ["product_manager"], isAdmin: false, isQa: false } as CurrentUser);
  expect(result.recentlyFailed).toMatchObject([{ id: String(failedId), title: "Search", reason: "Validation missing" }]);
});
