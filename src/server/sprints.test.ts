// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { Types } from "mongoose";
const m = vi.hoisted(() => ({ sprint: vi.fn(), project: vi.fn(), user: vi.fn(), leaves: vi.fn(), sprints: vi.fn(), items: vi.fn(), create: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/db", () => ({ connectDb: vi.fn() }));
vi.mock("@/server/auth", () => ({ adminActor: async () => ({ id: "admin" }), UserError: class extends Error {} }));
vi.mock("@/server/action", () => ({ run: async (fn: () => Promise<unknown>) => { try { return { ok: true, data: await fn() }; } catch (e) { return { ok: false, error: (e as Error).message }; } } }));
vi.mock("@/server/audit", () => ({ audit: vi.fn() }));
vi.mock("@/server/work", () => ({ getSettings: async () => ({ defaultWorkDays: [1, 2, 3, 4, 5] }) }));
vi.mock("@/server/models", () => ({ Sprint: { findById: m.sprint, find: m.sprints, create: m.create }, Project: { findById: m.project }, User: { findById: m.user }, Leave: { find: m.leaves }, WorkItem: { find: m.items } }));
import { assertProjectSprintBounds, validateItemSchedule, validateSprintDraft } from "./sprints";

const projectId = new Types.ObjectId().toString();
const sprintId = new Types.ObjectId().toString();
const assigneeId = new Types.ObjectId().toString();
const dates = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"];
const custom = { durationDays: 5, developmentDays: 4, qaDays: 1, deploymentDays: 0 };
const input = { sprintId, assigneeId, estimateHours: 8, plannedStartDate: "2026-11-30", plannedFinishDate: "2026-11-30" };
const lean = <T,>(value: T) => ({ lean: async () => value });
beforeEach(() => {
  vi.clearAllMocks();
  m.sprint.mockReturnValue(lean({ _id: sprintId, projectId, name: "Sprint 1", workingDates: dates, startDate: dates[0] }));
  m.project.mockReturnValue(lean({ _id: projectId, memberIds: [assigneeId], startDate: new Date("2026-11-01"), deadline: new Date("2027-01-31") }));
  m.user.mockReturnValue(lean({ isActive: true, roles: ["member"], capacityHoursPerDay: 8, workDays: [1, 2, 3, 4, 5] }));
  m.leaves.mockReturnValue(lean([]));
  m.sprints.mockReturnValue(lean([]));
  m.items.mockReturnValue(lean([]));
});
it("builds and saves a five-day sprint within a short project", async () => {
  m.project.mockReturnValue(lean({ startDate: new Date(dates[0]), deadline: new Date("2026-12-04") }));
  expect(await validateSprintDraft(projectId, { name: "Short", startDate: dates[0], ...custom })).toMatchObject({ ...custom, workingDates: dates.slice(0, 5) });
});
it("uses custom development allocation for task dates and capacity", async () => {
  m.sprint.mockReturnValue(lean({ _id: sprintId, projectId, startDate: dates[0], workingDates: dates.slice(0, 5), ...custom }));
  await expect(validateItemSchedule(projectId, { ...input, plannedFinishDate: "2026-12-04" })).rejects.toThrow(/development/i);
  await expect(validateItemSchedule(projectId, { ...input, plannedFinishDate: "2026-12-03", estimateHours: 32 })).resolves.toMatchObject({ plannedFinishDate: "2026-12-03" });
  await expect(validateItemSchedule(projectId, { ...input, plannedFinishDate: "2026-12-03", estimateHours: 33 })).rejects.toThrow(/capacity/i);
});
it("detects overlap and project bounds using a short sprint's actual end", async () => {
  m.sprints.mockReturnValue(lean([{ _id: "other", name: "Short", startDate: dates[0], workingDates: dates.slice(0, 5), ...custom }]));
  await expect(validateSprintDraft(projectId, { name: "Another", startDate: "2026-12-03", ...custom })).rejects.toThrow(/overlap/i);
  await expect(validateSprintDraft(projectId, { name: "Next", startDate: "2026-12-07", ...custom })).resolves.toMatchObject({ startDate: "2026-12-07" });
  await expect(assertProjectSprintBounds(projectId, new Date(dates[0]), new Date("2026-12-03"))).rejects.toThrow(/sprint/i);
});
it("preserves custom allocation and working-date snapshots on a name-only edit", async () => {
  m.sprint.mockReturnValue(lean({ _id: sprintId, projectId, name: "Short", startDate: dates[0], workingDates: dates.slice(0, 5), ...custom }));
  m.leaves.mockReturnValue(lean([{ from: "2026-12-01", to: "2026-12-01" }]));
  expect(await validateSprintDraft(projectId, { name: "Renamed", startDate: dates[0] }, sprintId)).toMatchObject({ ...custom, name: "Renamed", workingDates: dates.slice(0, 5) });
});
it("allows a name-only edit without revalidating historical assignee capacity", async () => {
  m.items.mockReturnValue(lean([{ _id: "done", title: "Delivered", assigneeId, estimateHours: 8, isProposed: false, plannedStartDate: dates[0], plannedFinishDate: dates[1] }]));
  m.user.mockReturnValue(lean({ isActive: false }));
  await expect(validateSprintDraft(projectId, { name: "Renamed", startDate: dates[0] }, sprintId)).resolves.toMatchObject({ name: "Renamed", scheduleUpdates: [] });
});
it("honors explicit working-day-position shifting when duration changes with the same start", async () => {
  m.sprint.mockReturnValue(lean({ _id: sprintId, projectId, name: "Short", startDate: dates[0], workingDates: dates.slice(0, 5), ...custom }));
  m.leaves.mockReturnValue(lean([{ from: "2026-12-01", to: "2026-12-01" }]));
  m.items.mockReturnValue(lean([{ _id: "child", title: "API", assigneeId, estimateHours: 8, isProposed: false, plannedStartDate: dates[0], plannedFinishDate: "2026-12-03" }]));
  expect(await validateSprintDraft(projectId, { name: "Longer", startDate: dates[0], durationDays: 6, developmentDays: 4, qaDays: 1, deploymentDays: 1, rescheduleWork: true }, sprintId)).toMatchObject({ scheduleUpdates: [{ id: "child", plannedStartDate: dates[0], plannedFinishDate: "2026-12-04" }] });
});
it("rejects shrinking a committed development window even with explicit shifting", async () => {
  m.items.mockReturnValue(lean([{ _id: "child", title: "API", assigneeId, estimateHours: 8, isProposed: false, plannedStartDate: dates[0], plannedFinishDate: dates[5] }]));
  await expect(validateSprintDraft(projectId, { name: "Short", startDate: dates[0], ...custom }, sprintId)).rejects.toThrow(/schedule/i);
  await expect(validateSprintDraft(projectId, { name: "Short", startDate: dates[0], ...custom, rescheduleWork: true }, sprintId)).rejects.toThrow(/development|Reschedule/i);
});
it("shifts custom schedules using the new allocation when the start changes", async () => {
  m.sprint.mockReturnValue(lean({ _id: sprintId, projectId, name: "Short", startDate: dates[0], workingDates: dates.slice(0, 5), ...custom }));
  m.items.mockReturnValue(lean([{ _id: "child", title: "API", assigneeId, estimateHours: 32, isProposed: false, plannedStartDate: dates[0], plannedFinishDate: "2026-12-03" }]));
  expect(await validateSprintDraft(projectId, { name: "Short", startDate: "2026-12-07", ...custom, rescheduleWork: true }, sprintId)).toMatchObject({ scheduleUpdates: [{ id: "child", plannedStartDate: "2026-12-07", plannedFinishDate: "2026-12-10" }] });
});
it("requires sprint membership before creating a task", async () => {
  await expect(validateItemSchedule(projectId, { ...input, sprintId: undefined })).rejects.toThrow(/sprint/i);
});
it("validates dates for unassigned work without querying personal capacity", async () => {
  await expect(validateItemSchedule(projectId, { ...input, assigneeId: null })).resolves.toMatchObject({ sprintId });
  expect(m.user).not.toHaveBeenCalled();
  await expect(validateItemSchedule(projectId, { ...input, assigneeId: null, plannedFinishDate: dates[8] })).rejects.toThrow(/development|six/i);
});
it("rejects QA-only assignees at the shared schedule boundary", async () => {
  m.user.mockReturnValue(lean({ isActive: true, roles: ["qa"], capacityHoursPerDay: 8, workDays: [1, 2, 3, 4, 5] }));
  await expect(validateItemSchedule(projectId, input)).rejects.toThrow(/developer/i);
});
it("rejects a sprint from a different project", async () => {
  m.sprint.mockReturnValue(lean({ projectId: new Types.ObjectId(), workingDates: dates }));
  await expect(validateItemSchedule(projectId, input)).rejects.toThrow(/project/i);
});
it("inherits the parent sprint and rejects a foreign parent", async () => {
  expect(await validateItemSchedule(projectId, { ...input, sprintId: undefined }, { projectId, sprintId })).toMatchObject({ sprintId });
  await expect(validateItemSchedule(projectId, input, { projectId: new Types.ObjectId(), sprintId })).rejects.toThrow(/project/i);
  await expect(validateItemSchedule(projectId, { ...input, sprintId: new Types.ObjectId().toString() }, { projectId, sprintId })).rejects.toThrow(/inherit/i);
});
it("rejects development dates in QA", async () => {
  await expect(validateItemSchedule(projectId, { ...input, plannedFinishDate: "2026-12-08" })).rejects.toThrow(/six/i);
});
it("rejects effort exceeding capacity or personal leave", async () => {
  await expect(validateItemSchedule(projectId, { ...input, estimateHours: 9 })).rejects.toThrow(/capacity/i);
  m.leaves.mockReturnValue(lean([{ from: "2026-11-30", to: "2026-11-30" }]));
  await expect(validateItemSchedule(projectId, input)).rejects.toThrow(/capacity/i);
});
it("rejects an inactive assignee or a non-member", async () => {
  m.user.mockReturnValue(lean({ isActive: false }));
  await expect(validateItemSchedule(projectId, input)).rejects.toThrow(/active/i);
  m.user.mockReturnValue(lean({ isActive: true }));
  m.project.mockReturnValue(lean({ memberIds: [] }));
  await expect(validateItemSchedule(projectId, input)).rejects.toThrow(/project/i);
});
it("builds the sprint preview within project bounds", async () => {
  expect(await validateSprintDraft(projectId, { name: "Sprint 1", startDate: dates[0] })).toMatchObject({ workingDates: dates });
  m.project.mockReturnValue(lean({ startDate: new Date("2026-11-01"), deadline: new Date("2026-12-10") }));
  await expect(validateSprintDraft(projectId, { name: "Sprint 1", startDate: dates[0] })).rejects.toThrow(/deadline/i);
});
it("rejects overlapping sprints", async () => {
  m.sprints.mockReturnValue(lean([{ _id: "other", name: "Sprint 0", startDate: "2026-11-23", workingDates: ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"] }]));
  await expect(validateSprintDraft(projectId, { name: "Sprint 1", startDate: dates[0] })).rejects.toThrow(/overlap/i);
});
it("rejects a case-insensitive duplicate name on non-overlapping sprint dates", async () => {
  m.sprints.mockReturnValue(lean([{ _id: "other", name: "Sprint Alpha", startDate: "2026-11-02", workingDates: ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13"] }]));
  await expect(validateSprintDraft(projectId, { name: "  sprint ALPHA  ", startDate: dates[0] })).rejects.toThrow(/name.*already|already.*name/i);
});
it("rejects renaming a sprint to another sprint's name", async () => {
  m.sprints.mockReturnValue(lean([{ _id: "other", name: "Release", startDate: "2026-11-02", workingDates: ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13"] }]));
  await expect(validateSprintDraft(projectId, { name: "RELEASE", startDate: dates[0] }, sprintId)).rejects.toThrow(/name.*already|already.*name/i);
});
it("allows keeping the edited sprint's own name and scopes duplicate lookup to its project", async () => {
  m.sprints.mockImplementation((filter) => lean(filter.projectId === projectId ? [{ _id: sprintId, name: "Sprint 1", startDate: dates[0], workingDates: dates }] : []));
  expect(await validateSprintDraft(projectId, { name: "SPRINT 1", startDate: dates[0] }, sprintId)).toMatchObject({ name: "SPRINT 1" });
});
it("does not recalculate a calendar snapshot for a name-only edit", async () => {
  m.leaves.mockReturnValue(lean([{ from: "2026-12-01", to: "2026-12-01" }]));
  expect(await validateSprintDraft(projectId, { name: "Renamed", startDate: dates[0] }, sprintId)).toMatchObject({ name: "Renamed", workingDates: dates });
});
it("rejects moving a sprint away from committed subtask dates", async () => {
  m.items.mockReturnValue(lean([{ isProposed: false, plannedStartDate: "2026-11-30", plannedFinishDate: "2026-12-01" }]));
  await expect(validateSprintDraft(projectId, { name: "Sprint 1", startDate: "2026-12-14" }, sprintId)).rejects.toThrow(/schedule/i);
});
it("counts all affected committed schedules and points to the date-shift checkbox", async () => {
  m.items.mockReturnValue(lean([
    { _id: "one", title: "Login API", isProposed: false, plannedStartDate: "2026-11-30", plannedFinishDate: "2026-12-01" },
    { _id: "two", title: "Account page", isProposed: false, plannedStartDate: "2026-12-02", plannedFinishDate: "2026-12-03" },
    { _id: "unchanged", title: "Still in range", isProposed: false, plannedStartDate: "2026-12-14", plannedFinishDate: "2026-12-15" },
    { _id: "proposal", title: "Unapproved idea", isProposed: true },
  ]));
  await expect(validateSprintDraft(projectId, { name: "Sprint 1", startDate: "2026-12-14" }, sprintId)).rejects.toThrow(/2 committed.*Shift existing development schedules/);
});
it("allows an explicitly confirmed date shift and returns the child schedule updates", async () => {
  m.items.mockReturnValue(lean([{ _id: "child", title: "API", assigneeId, estimateHours: 8, isProposed: false, plannedStartDate: "2026-11-30", plannedFinishDate: "2026-12-01" }]));
  expect(await validateSprintDraft(projectId, { name: "Sprint 1", startDate: "2026-12-14", rescheduleWork: true }, sprintId)).toMatchObject({ scheduleUpdates: [{ id: "child", plannedStartDate: "2026-12-14", plannedFinishDate: "2026-12-15" }] });
});

it("names overlaps and finds a free start beyond later sprints and holidays", async () => {
  m.sprints.mockReturnValue(lean([
    { _id: "one", name: "Sprint 0", startDate: "2026-11-23", workingDates: ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"] },
    { _id: "two", name: "Release", startDate: "2026-12-07", workingDates: ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"] },
  ]));
  m.leaves.mockReturnValue(lean([{ from: "2026-12-21", to: "2026-12-21" }]));
  await expect(validateSprintDraft(projectId, { name: "Sprint 1", startDate: dates[0] })).rejects.toThrow(/Sprint 0.*Release.*2026-12-22/);
});
it("does not suggest a free sprint start outside the project deadline", async () => {
  m.project.mockReturnValue(lean({ startDate: new Date("2026-11-01"), deadline: new Date("2026-12-11") }));
  m.sprints.mockReturnValue(lean([{ _id: "one", name: "Sprint 0", startDate: dates[0], workingDates: dates }]));
  await expect(validateSprintDraft(projectId, { name: "Sprint 1", startDate: dates[0] })).rejects.toThrow(/Sprint 0.*no.*ten.*working.*before.*deadline/i);
});
