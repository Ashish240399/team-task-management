// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { Types } from "mongoose";

const m = vi.hoisted(() => ({ dep: vi.fn(), project: vi.fn(), user: vi.fn(), sprint: vi.fn(), crCreate: vi.fn(), crUpdate: vi.fn(), item: vi.fn(), create: vi.fn(), preview: vi.fn(), baseline: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/server/planning-transaction", () => ({ withProjectPlanning: async (_: string, fn: () => Promise<unknown>) => fn(), withItemPlanning: async (_: string, fn: () => Promise<unknown>) => fn(), withDependencyPlanning: async (_: string, fn: () => Promise<unknown>) => fn() }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/db", () => ({ connectDb: vi.fn() }));
vi.mock("@/server/auth", () => ({ actor: vi.fn(), adminActor: async () => ({ id: "admin", name: "Team Lead" }), UserError: class extends Error {} }));
vi.mock("@/server/action", () => ({ run: async (fn: () => Promise<unknown>) => { try { return { ok: true, data: await fn() }; } catch (e) { return { ok: false, error: (e as Error).message }; } } }));
vi.mock("@/server/audit", () => ({ notify: vi.fn(), audit: vi.fn(), activity: vi.fn() }));
vi.mock("@/server/work", () => ({ loadItem: m.item }));
vi.mock("@/server/planning", () => ({ previewProjectChanges: m.preview }));
vi.mock("@/server/baseline", () => ({ saveBaseline: m.baseline }));
vi.mock("@/server/models", () => ({
  Dependency: { findById: m.dep },
  Project: { findById: m.project },
  User: { findById: m.user },
  ChangeRequest: { create: m.crCreate, updateOne: m.crUpdate },
  WorkItem: { create: m.create },
  Sprint: { findById: m.sprint },
  Leave: { find: () => ({ lean: async () => [] }) }, PushSubscription: {}, Settings: {}, Submission: {},
}));

import { convertDependencyAction } from "./admin";

const crId = new Types.ObjectId();
const schedule = { sprintId: new Types.ObjectId().toString(), plannedStartDate: "2026-11-30", plannedFinishDate: "2026-12-01" };
function setup(status: string) {
  const dep = { _id: new Types.ObjectId(), projectId: new Types.ObjectId(), providerId: new Types.ObjectId(), requesterId: new Types.ObjectId(), workItemId: new Types.ObjectId(), description: "Need the API spec", createdAt: new Date("2026-11-21T10:00:00Z"), providerItemId: null, save: vi.fn() };
  m.dep.mockResolvedValue(dep);
  const project = { status, name: "Alpha", baselineVersion: 2, memberIds: [dep.providerId] };
  m.project.mockImplementation(() => Object.assign(Promise.resolve(project), { lean: async () => project }));
  m.sprint.mockReturnValue({ lean: async () => ({ projectId: dep.projectId, workingDates: ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"] }) });
  m.user.mockReturnValue({ lean: async () => ({ name: "test user2", isActive: true, roles: ["member"], capacityHoursPerDay: 8, workDays: [1, 2, 3, 4, 5] }) });
  m.item.mockResolvedValue({ title: "Signup", priority: "high", blockedByItemIds: [], save: vi.fn() });
  m.create.mockResolvedValue({ _id: new Types.ObjectId(), id: "t1" });
  m.crCreate.mockResolvedValue({ _id: crId });
  m.preview.mockResolvedValue({ before: { finish: "2026-12-01", totalHours: 10 }, after: { finish: "2026-12-02", totalHours: 14 } });
  m.baseline.mockResolvedValue(3);
  return dep;
}
beforeEach(() => vi.clearAllMocks());

it("BUG-57 on an Active project, converting records a change request and a new baseline", async () => {
  setup("active");
  expect((await convertDependencyAction("d", { title: "Write API spec", estimateHours: 4, ...schedule })).ok).toBe(true);
  expect(m.crCreate).toHaveBeenCalledWith(expect.objectContaining({ origin: "late_missed", requestedBy: "test user2", hoursBefore: 10, hoursAfter: 14 }));
  expect(m.create).toHaveBeenCalledWith(expect.objectContaining({ addedViaCrId: crId }));
  expect(m.baseline).toHaveBeenCalled();
});

it("BUG-57 on a Planning project, converting just adds the task", async () => {
  setup("planning");
  expect((await convertDependencyAction("d", { title: "Write API spec", estimateHours: 4, ...schedule })).ok).toBe(true);
  expect(m.crCreate).not.toHaveBeenCalled();
  expect(m.create).toHaveBeenCalledWith(expect.not.objectContaining({ addedViaCrId: expect.anything() }));
});
