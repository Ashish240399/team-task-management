// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Types } from "mongoose";
import type { CurrentUser } from "./auth";

const m = vi.hoisted(() => ({ confirmed: false }));
const query = <T,>(value: T) => ({ lean: async () => value, sort() { return this; }, limit() { return this; } });
vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({ connectDb: vi.fn() }));
vi.mock("./work", () => ({ assertCanViewItem: async () => ({ memberIds: [testerId] }), getSettings: async () => ({ timezone: "Asia/Kolkata", autoPauseHours: 10 }) }));
vi.mock("./planning", () => ({ getProjection: async () => ({ items: {} }) }));
vi.mock("./models", () => ({
  WorkItem: { findById: () => query(item), find: () => query([]) },
  Project: { find: () => query([{ _id: projectId, status: "active", startDate: new Date("2026-01-01") }]) },
  Sprint: { find: () => query([{ _id: sprintId, projectId, startDate: "2026-01-01" }]) },
  User: { find: () => query([]), findOne: () => query(null) },
  TimeLog: { aggregate: async () => [], find: (filter: { approvalStatus?: string }) => query(filter.approvalStatus === "approved" ? [{ _id: new Types.ObjectId(), workItemId: itemId, userId: testerId, kind: "qa", source: "timer", startedAt: new Date("2026-11-30T14:30:00Z"), endedAt: null, durationMin: 0, submissionNumber: 1, confirmationRequestedAt: m.confirmed ? null : new Date("2026-11-30T16:30:00Z"), confirmedAt: m.confirmed ? new Date("2026-11-30T17:00:00Z") : null }] : []) },
  Submission: { find: () => query([]) }, Dependency: { find: () => query([]) },
  Comment: { find: () => query([]) }, Activity: { find: () => query([]) },
  TimeCorrection: { find: () => query([]) }, Issue: { find: () => query([]) },
}));
import { itemDetail } from "./queries";

const testerId = new Types.ObjectId(), itemId = new Types.ObjectId(), projectId = new Types.ObjectId(), sprintId = new Types.ObjectId();
const item = { _id: itemId, projectId, sprintId, title: "Late QA", status: "in_qa", assigneeId: new Types.ObjectId(), qaUserId: testerId, submissionCount: 1, estimateHours: 4, createdAt: new Date("2026-11-30") };
const tester = { id: String(testerId), roles: ["qa"], isQa: true, isAdmin: false } as CurrentUser;
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-30T17:30:00Z")); m.confirmed = false; });
afterEach(() => vi.useRealTimers());

it.each([false, true])("lets QA record individual issue results independently of the late timer confirmation (%s)", async confirmed => {
  m.confirmed = confirmed;
  expect((await itemDetail(tester, String(itemId))).can).toMatchObject({ logIssue: true, qaIssues: true });
});
