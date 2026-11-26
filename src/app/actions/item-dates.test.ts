// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { Types } from "mongoose";
const m = vi.hoisted(() => ({ user: {} as Record<string, unknown>, item: vi.fn(), access: vi.fn(), schedule: vi.fn(), children: vi.fn(), member: vi.fn(), project: vi.fn(), notify: vi.fn(), rollup: vi.fn(), audit: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/db", () => ({ connectDb: vi.fn() }));
vi.mock("@/server/planning-transaction", () => ({ withItemPlanning: async (_: string, work: () => Promise<unknown>) => work() }));
vi.mock("@/server/auth", () => ({ actor: async () => m.user, adminActor: async () => { if (!m.user.isAdmin) throw new Error("Admin required"); return m.user; }, UserError: class extends Error {} }));
vi.mock("@/server/work", () => ({ loadItem: m.item, assertCanViewItem: m.access, recomputeParent: m.rollup }));
vi.mock("@/server/sprints", () => ({ validateItemSchedule: m.schedule }));
vi.mock("@/server/audit", () => ({ audit: m.audit, activity: vi.fn(), notify: m.notify }));
vi.mock("@/server/models", () => ({ WorkItem: { exists: m.children }, Project: { findById: m.project }, User: { findById: m.member, find: () => ({ lean: async () => [{ _id: "admin" }] }) } }));
import { decideItemDatesAction, updateItemDatesAction } from "./items";
const dev = { id: "64b000000000000000000001", name: "Dev", isAdmin: false, roles: ["member"] };
const dates = { plannedStartDate: "2026-12-01", plannedFinishDate: "2026-12-02" };
const original = { plannedStartDate: "2026-11-30", plannedFinishDate: "2026-12-01" };
function task(extra = {}) {
  return { _id: new Types.ObjectId(), id: new Types.ObjectId().toString(), projectId: new Types.ObjectId(), sprintId: new Types.ObjectId(), parentId: null as Types.ObjectId | null, assigneeId: new Types.ObjectId(dev.id) as Types.ObjectId | null, status: "in_progress", isProposed: false, estimateHours: 4, title: "Login", ...original, dateChangeRequest: null as Record<string, unknown> | null, save: vi.fn(), ...extra };
}
beforeEach(() => {
  vi.clearAllMocks(); m.user = dev;
  m.children.mockResolvedValue(false); m.access.mockResolvedValue({});
  m.schedule.mockImplementation(async (_project, input) => ({ sprintId: input.sprintId, plannedStartDate: input.plannedStartDate, plannedFinishDate: input.plannedFinishDate }));
  m.member.mockReturnValue({ lean: async () => ({ isActive: true, roles: ["member"] }) });
  m.project.mockReturnValue({ lean: async () => ({ memberIds: [new Types.ObjectId(dev.id)] }) });
});
it.each([true, false])("requests new dates for assigned=%s work without applying them", async assigned => {
  const item = task({ assigneeId: assigned ? new Types.ObjectId(dev.id) : null }); m.item.mockResolvedValue(item);
  expect(await updateItemDatesAction(item.id, dates)).toMatchObject({ ok: true, data: { pendingApproval: true } });
  expect(item).toMatchObject(original);
  expect(item.dateChangeRequest).toMatchObject(dates);
  expect(m.notify).toHaveBeenCalledWith(["admin"], expect.objectContaining({ href: "/approvals" }), dev.id);
  expect(m.rollup).not.toHaveBeenCalled();
});
it("applies an approved request and updates its parent rollup", async () => {
  const item = task(); m.item.mockResolvedValue(item);
  await updateItemDatesAction(item.id, dates);
  const requestId = String(item.dateChangeRequest!.id);
  m.user = { ...dev, id: "64b000000000000000000002", isAdmin: true, roles: ["admin"] };
  expect(await decideItemDatesAction(item.id, requestId, true)).toMatchObject({ ok: true });
  expect(item).toMatchObject({ ...dates, dateChangeRequest: null, status: "in_progress", estimateHours: 4 });
  expect(m.schedule).toHaveBeenCalledTimes(2);
  expect(m.rollup).toHaveBeenCalledWith(item.parentId);
  expect(await decideItemDatesAction(item.id, requestId, true)).toMatchObject({ ok: false });
});
it("rejects a request without changing the effective dates", async () => {
  const item = task({ assigneeId: null }); m.item.mockResolvedValue(item);
  await updateItemDatesAction(item.id, dates); m.user = { ...dev, isAdmin: true };
  expect(await decideItemDatesAction(item.id, String(item.dateChangeRequest!.id), false, "Keep the current plan")).toMatchObject({ ok: true });
  expect(item).toMatchObject({ ...original, dateChangeRequest: null });
});
it.each(["plannedStartDate", "sprintId", "assigneeId"])("rejects stale approval after %s changes", async field => {
  const item = task(); m.item.mockResolvedValue(item); await updateItemDatesAction(item.id, dates);
  Object.assign(item, { [field]: field === "plannedStartDate" ? "2026-12-01" : new Types.ObjectId() });
  m.user = { ...dev, isAdmin: true };
  expect(await decideItemDatesAction(item.id, String(item.dateChangeRequest!.id), true)).toMatchObject({ ok: false, error: expect.stringMatching(/fresh request/) });
  expect(item.dateChangeRequest).not.toBeNull();
});
it("rechecks schedule validation at approval", async () => {
  const item = task(); m.item.mockResolvedValue(item); await updateItemDatesAction(item.id, dates);
  m.user = { ...dev, isAdmin: true }; m.schedule.mockRejectedValueOnce(new Error("Capacity changed"));
  expect(await decideItemDatesAction(item.id, String(item.dateChangeRequest!.id), true)).toMatchObject({ ok: false });
  expect(item).toMatchObject(original);
});
it("rejects invalid schedules and extra mutation fields", async () => {
  const item = task(); m.item.mockResolvedValue(item); m.schedule.mockRejectedValueOnce(new Error("Outside Development days"));
  expect(await updateItemDatesAction(item.id, dates)).toMatchObject({ ok: false });
  expect(await updateItemDatesAction(item.id, { ...dates, sprintId: "other" } as typeof dates)).toMatchObject({ ok: false });
  expect(item.save).not.toHaveBeenCalled();
});
it("enforces project access, development role and admin approval authority", async () => {
  const item = task(); m.item.mockResolvedValue(item);
  m.access.mockRejectedValueOnce(new Error("No project access"));
  expect(await updateItemDatesAction(item.id, dates)).toMatchObject({ ok: false });
  m.user = { ...dev, roles: ["qa"] };
  expect(await updateItemDatesAction(item.id, dates)).toMatchObject({ ok: false });
  expect(await decideItemDatesAction(item.id, crypto.randomUUID(), true)).toMatchObject({ ok: false });
  expect(item.save).not.toHaveBeenCalled();
});
it("prevents overwriting a pending request and editing parent rollups", async () => {
  const item = task(); m.item.mockResolvedValue(item); await updateItemDatesAction(item.id, dates);
  expect(await updateItemDatesAction(item.id, dates)).toMatchObject({ ok: false });
  item.dateChangeRequest = null; m.children.mockResolvedValueOnce(true);
  expect(await updateItemDatesAction(item.id, dates)).toMatchObject({ ok: false });
});
