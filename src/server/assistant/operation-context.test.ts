// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UserError, type CurrentUser } from "@/server/auth";
import { buildSprintDates } from "@/lib/domain/sprints";

const db = vi.hoisted(() => {
  const names = ["Project", "User", "WorkItem", "Sprint", "Issue", "Comment", "Dependency", "TimeLog", "TimeCorrection", "Submission", "Leave", "Notification", "Settings"];
  const models = Object.fromEntries(names.map(name => [name, { rows: [] as Record<string, unknown>[], find: vi.fn(), findOne: vi.fn() }]));
  return { models, connectDb: vi.fn(), validateSprintDraft: vi.fn(), validateItemSchedule: vi.fn() };
});
vi.mock("server-only", () => ({}));
vi.mock("@/server/db", () => ({ connectDb: db.connectDb }));
vi.mock("@/server/auth", () => ({ UserError: class extends Error {} }));
vi.mock("@/server/models", () => db.models);
vi.mock("@/server/sprints", () => ({ validateSprintDraft: db.validateSprintDraft, validateItemSchedule: db.validateItemSchedule }));
import { createOperationContext, referenceSchema, resolveAdminReference } from "./operation-context";

const ownerId = "111111111111111111111111";
const projectId = "222222222222222222222222";
const itemId = "333333333333333333333333";
const otherId = "444444444444444444444444";
const admin: CurrentUser = { id: ownerId, name: "Admin", username: "admin", roles: ["admin"], isAdmin: true, isQa: false, capacityHoursPerDay: 8 };
const project = { _id: projectId, name: "Launch", description: "Current", priority: "high", status: "active", memberIds: [ownerId], updatedAt: new Date("2026-11-24T09:00:00Z"), __v: 0 };
const item = { _id: itemId, title: "Fix input", description: "Current", priority: "medium", assigneeId: ownerId, estimateHours: 2, qaRequired: false, sprintId: otherId, plannedStartDate: "2026-11-24", plannedFinishDate: "2026-11-25", status: "paused", qaCycles: 0, submissionCount: 0, branch: null };

beforeEach(() => {
  vi.resetAllMocks();
  for (const model of Object.values(db.models)) {
    model.rows = [];
    model.find.mockImplementation((filter: Record<string, unknown>) => {
      const chain = { limit: vi.fn(), sort: vi.fn(), lean: vi.fn() };
      chain.limit.mockReturnValue(chain);
      chain.sort.mockReturnValue(chain);
      chain.lean.mockImplementation(async () => model.rows.filter(row =>
        ["parentId", "isProposed"].every(key => !(key in filter) || row[key] === filter[key])));
      return chain;
    });
    model.findOne.mockImplementation((filter: Record<string, unknown>) => ({ lean: async () => model.rows.find(row => !filter._id || String(row._id) === String(filter._id)) ?? null }));
  }
  db.models.Settings.rows = [{ _id: otherId, key: "global", timezone: "Asia/Kolkata", autoPauseHours: 10, deadlineBufferDays: 1, overEstimateRemainderPct: 25, withinEstimateTolerancePct: 10, defaultHoursPerDay: 8, defaultWorkDays: [1, 2, 3, 4, 5], __v: 0 }];
  db.models.User.rows = [{ _id: ownerId, name: "Admin", roles: ["admin"], isActive: true }];
  db.models.Sprint.rows = [{ _id: otherId, name: "Sprint 1" }];
});

describe("bounded authorized reference resolution", () => {
  it("rejects non-admin callers before connecting or querying", async () => {
    await expect(resolveAdminReference({ ...admin, isAdmin: false }, { kind: "projects", query: "Launch" })).rejects.toThrow(/admin/i);
    expect(db.connectDb).not.toHaveBeenCalled();
    expect(db.models.Project.find).not.toHaveBeenCalled();
    expect(() => createOperationContext({ ...admin, isAdmin: false })).toThrow(/admin/i);
  });

  it("accepts only explicit record kinds, bounded literal queries and valid optional project IDs", () => {
    expect(referenceSchema.safeParse({ kind: "sessions", query: "all" }).success).toBe(false);
    expect(referenceSchema.safeParse({ kind: "users", query: "a", filter: {} }).success).toBe(false);
    expect(referenceSchema.safeParse({ kind: "items", query: "a", projectId: "wrong" }).success).toBe(false);
    expect(referenceSchema.safeParse({ kind: "items", query: "x".repeat(201) }).success).toBe(false);
    expect(referenceSchema.safeParse({ kind: "items", query: " " }).success).toBe(false);
  });

  it("escapes text as a literal query, caps matches at 20, and never selects credentials", async () => {
    db.models.User.rows = [{ _id: ownerId, name: "A.*", username: "user", roles: ["member"], passwordHash: "hidden", passwordEnc: "hidden" }];
    const result = await resolveAdminReference(admin, { kind: "users", query: "A.*" });
    expect(result).toEqual([{ id: ownerId, label: "A.*", name: "A.*", username: "user", roles: ["member"] }]);
    const [filter, projection] = db.models.User.find.mock.calls[0];
    expect(filter.$or[0].name).toEqual(/A\.\*/i);
    expect(projection.passwordHash).toBeUndefined();
    expect(projection.passwordEnc).toBeUndefined();
    expect(db.models.User.find.mock.results[0].value.limit).toHaveBeenCalledWith(20);
  });

  it.each([
    ["projects", "Project"], ["items", "WorkItem"], ["sprints", "Sprint"], ["issues", "Issue"], ["comments", "Comment"],
    ["dependencies", "Dependency"], ["timeLogs", "TimeLog"], ["timeCorrections", "TimeCorrection"], ["submissions", "Submission"], ["leaves", "Leave"],
  ] as const)("resolves %s IDs through their fixed model", async (kind, model) => {
    db.models[model].rows = [{ _id: itemId, title: "Record", name: "Record" }];
    expect((await resolveAdminReference(admin, { kind, query: itemId }))[0].id).toBe(itemId);
    expect(db.models[model].find.mock.calls[0][0]).toEqual({ _id: itemId });
  });

  it("scopes project-owned records and notifications to their authorized owner", async () => {
    await resolveAdminReference(admin, { kind: "issues", query: "bad input", projectId });
    expect(db.models.Issue.find.mock.calls[0][0]).toMatchObject({ projectId });
    await resolveAdminReference(admin, { kind: "notifications", query: otherId });
    expect(db.models.Notification.find.mock.calls[0][0]).toEqual({ _id: otherId, userId: ownerId });
  });
  it("resolves a numeric issue query by its issue number as well as literal text", async () => {
    await resolveAdminReference(admin, { kind: "issues", query: "7", projectId });
    expect(db.models.Issue.find.mock.calls[0][0]).toEqual({ projectId, $or: [{ title: /7/i }, { description: /7/i }, { number: 7 }] });
  });
});

describe("operation edit hydration", () => {
  it("preserves project fields and membership while overlaying the supplied change", async () => {
    db.models.Project.rows = [{ ...project, passwordHash: "hidden", archived: true }];
    expect(await createOperationContext(admin).hydrate("updateProjectAction", { projectId, name: "Next" })).toEqual({ projectId, name: "Next", description: "Current", priority: "high", status: "active", memberIds: [ownerId] });
  });
  it("preserves item assignee, false QA choice and sprint range while overlaying zero", async () => {
    db.models.WorkItem.rows = [item];
    expect(await createOperationContext(admin).hydrate("updateItemAction", { itemId, estimateHours: 0 })).toEqual({ itemId, title: "Fix input", description: "Current", priority: "medium", assigneeId: ownerId, estimateHours: 0, qaRequired: false, sprintId: otherId, plannedStartDate: "2026-11-24", plannedFinishDate: "2026-11-25" });
  });
  it("omits legacy null request metadata so the original update preserves it without inventing origin", async () => {
    db.models.WorkItem.rows = [{ ...item, origin: null, requestedBy: null, requestedAt: null }];
    const fields = await createOperationContext(admin).hydrate("updateItemAction", { itemId, title: "Next" });
    expect(fields).not.toHaveProperty("origin");
    expect(fields).not.toHaveProperty("requestedBy");
    expect(fields).not.toHaveProperty("requestedAt");
    expect(fields.title).toBe("Next");
  });
  it("preserves editable user profile fields without copying usernames or credentials", async () => {
    db.models.User.rows = [{ _id: ownerId, name: "Ana", username: "ana", roles: ["qa"], email: "ana@example.com", phone: "123", capacityHoursPerDay: 6, passwordHash: "hidden", passwordEnc: "hidden" }];
    expect(await createOperationContext(admin).hydrate("updateUserAction", { userId: ownerId, name: "Anna" })).toEqual({ userId: ownerId, name: "Anna", roles: ["qa"], email: "ana@example.com", phone: "123", capacityHoursPerDay: 6 });
  });
  it("preserves settings for partial edits and never hydrates defaults for create operations", async () => {
    const context = createOperationContext(admin);
    expect(await context.hydrate("updateSettingsAction", { deadlineBufferDays: 0 })).toEqual({ autoPauseHours: 10, deadlineBufferDays: 0, overEstimateRemainderPct: 25, withinEstimateTolerancePct: 10, defaultHoursPerDay: 8, defaultWorkDays: [1, 2, 3, 4, 5] });
    expect(await context.hydrate("createProjectAction", { name: "New" })).toEqual({ name: "New" });
  });
});

describe("reference and state snapshots", () => {
  it("preserves existing sprint fields on edits without inheriting rescheduling consent", async () => {
    db.models.Sprint.rows = [{ _id: otherId, projectId, name: "Sprint 1", startDate: "2026-11-26", rescheduleWork: true }];
    expect(await createOperationContext(admin).hydrate("saveSprintAction", { sprintId: otherId, startDate: "2026-11-30" })).toEqual({ sprintId: otherId, projectId, name: "Sprint 1", startDate: "2026-11-30" });
  });

  it.each(["adminEditLogAction", "requestCorrectionAction"])("%s preserves the selected entry's date and unchanged time in IST", async operation => {
    db.models.TimeLog.rows = [{ _id: otherId, startedAt: new Date("2026-11-25T23:30:00Z"), endedAt: new Date("2026-11-26T00:30:00Z"), reason: "Old reason" }];
    expect(await createOperationContext(admin).hydrate(operation, { logId: otherId, end: "07:00" })).toEqual({ logId: otherId, date: "2026-11-26", start: "05:00", end: "07:00" });
  });

  it("preserves the current username and a converted dependency's title like the UI", async () => {
    db.models.User.rows = [{ _id: ownerId, username: "current-admin" }];
    db.models.Dependency.rows = [{ _id: otherId, description: "Implement the billing endpoint" }];
    const context = createOperationContext(admin);
    expect(await context.hydrate("changeOwnCredentialsAction", {})).toEqual({ username: "current-admin" });
    expect(await context.hydrate("changeOwnCredentialsAction", { username: "new-admin" })).toEqual({ username: "new-admin" });
    expect(await context.hydrate("convertDependencyAction", { dependencyId: otherId })).toEqual({ dependencyId: otherId, title: "Implement the billing endpoint" });
  });

  it("preserves effective settings defaults when no settings row has been saved", async () => {
    db.models.Settings.rows = [];
    expect(await createOperationContext(admin).hydrate("updateSettingsAction", { deadlineBufferDays: 0 })).toEqual({ autoPauseHours: 10, deadlineBufferDays: 0, overEstimateRemainderPct: 25, withinEstimateTolerancePct: 10, defaultHoursPerDay: 8, defaultWorkDays: [1, 2, 3, 4, 5] });
  });

  it("invalidates a credential edit when the server-hydrated username changes", async () => {
    db.models.User.rows = [{ _id: ownerId, username: "current-admin" }];
    const context = createOperationContext(admin);
    const before = await context.inspect("changeOwnCredentialsAction", { username: "current-admin" });
    db.models.User.rows[0].username = "updated-admin";
    expect((await context.inspect("changeOwnCredentialsAction", { username: "current-admin" })).fingerprint).not.toBe(before.fingerprint);
  });

  it("selects a submission's only commit without asking for its internal array position", async () => {
    db.models.Submission.rows = [{ _id: otherId, commits: [{ url: "https://github.com/a/b/commit/1234567" }] }];
    const context = createOperationContext(admin);
    expect(await context.hydrate("fixCommitLinkAction", { submissionId: otherId, url: "https://github.com/a/b/commit/abcdef0" })).toEqual({ submissionId: otherId, commitIndex: 0, url: "https://github.com/a/b/commit/abcdef0" });
    db.models.Submission.rows[0].commits = [{ url: "first" }, { url: "second" }];
    expect(await context.hydrate("fixCommitLinkAction", { submissionId: otherId })).not.toHaveProperty("commitIndex");
  });

  it("never overlaps database loads while inspecting records in one transaction", async () => {
    db.models.Project.rows = [project];
    let active = 0;
    let peak = 0;
    for (const model of Object.values(db.models)) {
      const findOne = model.findOne.getMockImplementation()!;
      model.findOne.mockImplementation((...args) => {
        const query = findOne(...args);
        return { lean: async () => {
          active++;
          peak = Math.max(peak, active);
          try {
            await Promise.resolve();
            return await query.lean();
          } finally {
            active--;
          }
        } };
      });
    }
    const result = await createOperationContext(admin).inspect("updateProjectAction", { projectId, memberIds: [ownerId] });
    expect(result.labels).toMatchObject({ [projectId]: "Launch", [ownerId]: "Admin" });
    expect(peak).toBe(1);
    expect(active).toBe(0);
  });

  it("invalidates work previews when their linked project's status or membership changes", async () => {
    db.models.Project.rows = [project];
    db.models.WorkItem.rows = [{ ...item, projectId }];
    const context = createOperationContext(admin);
    const before = await context.inspect("startTimerAction", { itemId });
    db.models.Project.rows = [{ ...project, status: "on_hold" }];
    expect((await context.inspect("startTimerAction", { itemId })).fingerprint).not.toBe(before.fingerprint);
    db.models.Project.rows = [{ ...project, memberIds: [] }];
    expect((await context.inspect("startTimerAction", { itemId })).fingerprint).not.toBe(before.fingerprint);
  });

  it("excludes credentials from fingerprints even if a database double returns them", async () => {
    db.models.User.rows = [{ _id: ownerId, name: "Ana", passwordHash: "before", passwordEnc: "before" }];
    const context = createOperationContext(admin);
    const before = await context.inspect("resetPasswordAction", { userId: ownerId });
    db.models.User.rows[0].passwordHash = "after";
    db.models.User.rows[0].passwordEnc = "after";
    expect((await context.inspect("resetPasswordAction", { userId: ownerId })).fingerprint).toBe(before.fingerprint);
  });

  it("resolves nested explicit ID fields into labels and rejects absent valid records", async () => {
    db.models.Project.rows = [project];
    db.models.User.rows = [{ _id: ownerId, name: "Ana", isActive: true }];
    const context = createOperationContext(admin);
    const snapshot = await context.inspect("applyChangeRequestAction", { projectId, changes: [{ kind: "add", assigneeId: ownerId }] });
    expect(snapshot.labels).toMatchObject({ [projectId]: "Launch", [ownerId]: "Ana" });
    expect(snapshot.fingerprint).toMatch(/^[a-f\d]{64}$/);
    await expect(context.inspect("deleteItemAction", { itemId })).rejects.toThrow(/no longer exists|not found/i);
  });
  it("skips invalid partial IDs and arbitrary ID-looking prose", async () => {
    const result = await createOperationContext(admin).inspect("createIssueAction", { itemId: "partial", description: itemId });
    expect(result.labels).toEqual({});
    expect(db.models.WorkItem.findOne).not.toHaveBeenCalled();
  });
  it("changes fingerprints for actual edits, membership and unversioned settings, but ignores object key order", async () => {
    db.models.Project.rows = [project];
    const context = createOperationContext(admin);
    const before = await context.inspect("updateProjectAction", { projectId });
    db.models.Project.rows = [Object.fromEntries(Object.entries(project).reverse())];
    expect((await context.inspect("updateProjectAction", { projectId })).fingerprint).toBe(before.fingerprint);
    db.models.Project.rows = [{ ...project, memberIds: [] }];
    expect((await context.inspect("updateProjectAction", { projectId })).fingerprint).not.toBe(before.fingerprint);
    db.models.Project.rows = [project];
    db.models.Settings.rows[0].deadlineBufferDays = 0;
    expect((await context.inspect("updateProjectAction", { projectId })).fingerprint).not.toBe(before.fingerprint);
  });
  it("includes comment edits and commit-link changes despite their timestamp-free model", async () => {
    db.models.Comment.rows = [{ _id: itemId, body: "Before", editedAt: null }];
    db.models.Submission.rows = [{ _id: otherId, number: 1, commits: [{ url: "before" }] }];
    const context = createOperationContext(admin);
    const before = await context.inspect("editCommentAction", { commentId: itemId, submissionId: otherId });
    db.models.Comment.rows[0].body = "After";
    expect((await context.inspect("editCommentAction", { commentId: itemId, submissionId: otherId })).fingerprint).not.toBe(before.fingerprint);
    db.models.Comment.rows[0].body = "Before";
    db.models.Submission.rows[0].commits = [{ url: "after" }];
    expect((await context.inspect("fixCommitLinkAction", { commentId: itemId, submissionId: otherId })).fingerprint).not.toBe(before.fingerprint);
  });
  it("applies recipient filtering while validating notification IDs", async () => {
    db.models.Notification.rows = [{ _id: itemId, text: "Assigned", userId: ownerId }];
    await createOperationContext(admin).inspect("markReadAction", { notificationIds: [itemId] });
    expect(db.models.Notification.findOne.mock.calls[0][0]).toEqual({ _id: itemId, userId: ownerId });
  });
});

describe("state-dependent work questions", () => {
  it("snapshots the current timer for the auto-pausing running timer action", async () => {
    db.models.TimeLog.rows = [{ _id: otherId, userId: ownerId, workItemId: itemId, kind: "dev", endedAt: null }];
    const context = createOperationContext(admin);
    const before = await context.inspect("getRunningTimerAction", {});
    db.models.TimeLog.rows = [];
    expect((await context.inspect("getRunningTimerAction", {})).fingerprint).not.toBe(before.fingerprint);
  });
  it("asks for a missing branch and fix explanation based on current item state", async () => {
    db.models.WorkItem.rows = [{ ...item, submissionCount: 1 }];
    const context = createOperationContext(admin);
    expect((await context.requirements("completeAction", { itemId })).map(issue => issue.field).sort()).toEqual(["branch", "fixDescription"]);
    expect(await context.requirements("completeAction", { itemId, branch: "fix/input", fixDescription: "Handled null" })).toEqual([]);
    expect((await context.requirements("startTimerAction", { itemId })).map(issue => issue.field)).toEqual(["branch"]);
    db.models.WorkItem.rows = [{ ...item, status: "in_qa" }];
    expect(await context.requirements("startTimerAction", { itemId })).toEqual([]);
  });
  it("starts another timer without asking to pause the current task", async () => {
    db.models.WorkItem.rows = [{ ...item, branch: "fix/input" }];
    db.models.TimeLog.rows = [{ _id: otherId, userId: ownerId, workItemId: projectId, kind: "dev", endedAt: null }];
    const context = createOperationContext(admin);
    expect(await context.hydrate("startTimerAction", { itemId, confirmSwitch: false })).toEqual({ itemId, confirmSwitch: false });
    expect(await context.requirements("startTimerAction", { itemId, confirmSwitch: false })).toEqual([]);
    expect(await context.requirements("startTimerAction", { itemId, confirmSwitch: true })).toEqual([]);
    const before = await context.inspect("startTimerAction", { itemId });
    db.models.TimeLog.rows = [];
    expect((await context.inspect("startTimerAction", { itemId })).fingerprint).not.toBe(before.fingerprint);
  });
  it("invalidates timer previews when a second concurrent timer changes", async () => {
    db.models.TimeLog.rows = [
      { _id: otherId, userId: ownerId, workItemId: itemId, source: "timer", kind: "dev", endedAt: null },
      { _id: projectId, userId: ownerId, workItemId: otherId, source: "timer", kind: "dev", endedAt: null },
    ];
    const context = createOperationContext(admin);
    const before = await context.inspect("getRunningTimerAction", {});
    db.models.TimeLog.rows[1].endedAt = new Date("2026-11-26T12:00:00Z");
    expect((await context.inspect("getRunningTimerAction", {})).fingerprint).not.toBe(before.fingerprint);
  });
});

describe("calendar-aware sprint previews", () => {
  const fields = { projectId, name: "Sprint 2", startDate: "2026-11-23", rescheduleWork: false };
  beforeEach(() => {
    db.models.Project.rows = [project];
    db.validateSprintDraft.mockImplementation(async (_projectId, input) => ({
      projectId, ...input,
      workingDates: buildSprintDates(input.startDate, [1, 2, 3, 4, 5], db.models.Leave.rows.filter(row => row.userId === null).map(row => ({ from: String(row.from), to: String(row.to) })), input.durationDays),
      scheduleUpdates: [],
    }));
  });

  it("hydrates an existing custom sprint without losing its team allocation", async () => {
    const configuration = { durationDays: 5, developmentDays: 4, qaDays: 1, deploymentDays: 0 };
    db.models.Sprint.rows = [{ _id: otherId, projectId, name: "Short", startDate: "2026-11-23", workingDates: ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27"], ...configuration }];
    expect(await createOperationContext(admin).hydrate("saveSprintAction", { sprintId: otherId, name: "Renamed" })).toMatchObject({ sprintId: otherId, projectId, name: "Renamed", startDate: "2026-11-23", ...configuration });
  });

  it("previews custom phases and fingerprints changed allocations", async () => {
    const context = createOperationContext(admin);
    const configuration = { durationDays: 5, developmentDays: 4, qaDays: 1, deploymentDays: 0 };
    const result = await context.inspect("saveSprintAction", { ...fields, ...configuration });
    expect(result.details).toEqual(expect.arrayContaining([
      { label: "Development", value: "2026-11-23 through 2026-11-26" },
      { label: "QA", value: "2026-11-27 through 2026-11-27" },
      { label: "Sprint end", value: "2026-11-27" },
    ]));
    expect(result.details?.some(detail => detail.label === "Deployment")).toBe(false);
    expect(db.validateSprintDraft).toHaveBeenCalledWith(projectId, { ...configuration, name: fields.name, startDate: fields.startDate, rescheduleWork: false }, undefined);
    const changed = await context.inspect("saveSprintAction", { ...fields, ...configuration, developmentDays: 3, qaDays: 2 });
    expect(changed.fingerprint).not.toBe(result.fingerprint);
  });

  it("freezes company holiday additions and shows the actual development, QA, deployment and end dates", async () => {
    const context = createOperationContext(admin);
    const before = await context.inspect("saveSprintAction", fields);
    expect((before as { details?: { label: string; value: string }[] }).details).toEqual(expect.arrayContaining([
      { label: "Development", value: "2026-11-23 through 2026-11-30" },
      { label: "QA", value: "2026-12-01 through 2026-12-03" },
      { label: "Deployment", value: "2026-12-04" },
      { label: "Sprint end", value: "2026-12-04" },
    ]));
    db.models.Leave.rows = [{ _id: "777777777777777777777777", userId: null, from: "2026-11-26", to: "2026-11-26", note: "Company holiday" }];
    const after = await context.inspect("saveSprintAction", fields);
    expect(after.fingerprint).not.toBe(before.fingerprint);
    expect((after as { details?: { label: string; value: string }[] }).details).toContainEqual({ label: "Deployment", value: "2026-12-07" });
    expect(db.validateSprintDraft).toHaveBeenCalledWith(projectId, { name: "Sprint 2", startDate: "2026-11-23", rescheduleWork: false }, undefined);
  });

  it("snapshots personal leave for affected people within the planned dates", async () => {
    db.models.WorkItem.rows = [item];
    const context = createOperationContext(admin);
    const before = await context.inspect("updateItemAction", { itemId });
    db.models.Leave.rows = [{ _id: "777777777777777777777777", userId: ownerId, from: "2026-11-24", to: "2026-11-24", note: "Leave" }];
    expect((await context.inspect("updateItemAction", { itemId })).fingerprint).not.toBe(before.fingerprint);
    expect(db.models.Leave.find.mock.calls[0][0]).toEqual({ $or: [{ userId: null }, { userId: { $in: [ownerId] } }], from: { $lte: "2026-11-25" }, to: { $gte: "2026-11-24" } });
  });

  it("invalidates an existing sprint even when its committed working-date snapshot stays unchanged", async () => {
    const draft = await db.validateSprintDraft(projectId, fields);
    db.validateSprintDraft.mockResolvedValue(draft);
    const context = createOperationContext(admin);
    const before = await context.inspect("saveSprintAction", { ...fields, sprintId: otherId });
    db.models.Leave.rows = [{ _id: "777777777777777777777777", userId: null, from: "2026-11-26", to: "2026-11-26" }];
    const after = await context.inspect("saveSprintAction", { ...fields, sprintId: otherId });
    expect(after.details).toEqual(before.details);
    expect(after.fingerprint).not.toBe(before.fingerprint);
  });

  it("bounds the calendar snapshot and refuses to silently omit additional matching leave", async () => {
    db.models.Leave.rows = Array.from({ length: 201 }, (_, index) => ({ _id: String(index).padStart(24, "0"), userId: null, from: "2026-11-26", to: "2026-11-26" }));
    await expect(createOperationContext(admin).inspect("saveSprintAction", fields)).rejects.toThrow(/too many calendar records/i);
    expect(db.models.Leave.find.mock.results.at(-1)!.value.limit).toHaveBeenCalledWith(201);
  });

  it("shows the count and exact existing work date shifts derived by the sprint validator", async () => {
    db.models.WorkItem.rows = [item];
    db.validateSprintDraft.mockResolvedValue({ projectId, name: "Sprint 2", startDate: "2026-11-23", workingDates: ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"], scheduleUpdates: [{ id: itemId, plannedStartDate: "2026-11-26", plannedFinishDate: "2026-11-27" }] });
    const result = await createOperationContext(admin).inspect("saveSprintAction", { ...fields, sprintId: otherId, rescheduleWork: true });
    expect((result as { details?: { label: string; value: string }[] }).details).toEqual(expect.arrayContaining([
      { label: "Work rescheduling", value: "1 existing work item will shift" },
      { label: "Shift: Fix input", value: "2026-11-24 through 2026-11-25 → 2026-11-26 through 2026-11-27" },
    ]));
  });

  it("does not derive a sprint for incomplete or malformed draft fields", async () => {
    const result = await createOperationContext(admin).inspect("saveSprintAction", { projectId, name: "Sprint 2" });
    expect((result as { details?: unknown[] }).details ?? []).toEqual([]);
    expect(db.validateSprintDraft).not.toHaveBeenCalled();
    await createOperationContext(admin).inspect("saveSprintAction", { ...fields, startDate: "2026-11" });
    expect(db.validateSprintDraft).not.toHaveBeenCalled();
  });

  it("asks for a different sprint name when authoritative validation finds a duplicate", async () => {
    db.validateSprintDraft.mockRejectedValue(new UserError("A sprint with this name already exists in this project. Choose a different name."));
    expect(await createOperationContext(admin).requirements("saveSprintAction", fields)).toEqual([{ field: "name", message: "A sprint with this name already exists in this project. Choose a different name." }]);
  });

  it("treats a newly invalid sprint calendar as a changed fingerprint rather than losing the stale check", async () => {
    const context = createOperationContext(admin);
    const before = await context.inspect("saveSprintAction", fields);
    db.validateSprintDraft.mockRejectedValue(new UserError("The sprint must start on a working day outside shared holidays."));
    db.models.Leave.rows = [{ _id: "777777777777777777777777", userId: null, from: "2026-11-23", to: "2026-11-23" }];
    const after = await context.inspect("saveSprintAction", fields);
    expect(after.fingerprint).not.toBe(before.fingerprint);
    expect(await context.requirements("saveSprintAction", fields)).toEqual([{ field: "startDate", message: "The sprint must start on a working day outside shared holidays." }]);
  });
});

describe("trusted proposal review context", () => {
  const proposalId = "555555555555555555555555";
  const childId = "666666666666666666666666";
  const range = { plannedStartDate: "2026-11-24", plannedFinishDate: "2026-11-25" };
  beforeEach(() => {
    db.models.WorkItem.rows = [
      { ...item, _id: proposalId, parentId: itemId, isProposed: true, estimateHours: 3, originalPlan: null },
      { ...item, estimateHours: 8, originalPlan: { estimateHours: 8, ...range } },
      { ...item, _id: childId, parentId: itemId, isProposed: false, estimateHours: 8 },
    ];
  });

  it("hydrates the actual proposed estimate and schedule and replaces a forged impact key without inventing acceptance", async () => {
    const fields = await createOperationContext(admin).hydrate("approveProposalAction", { itemId: proposalId, approve: true, decision: { scopeConfirmed: false, impactKey: "forged" } });
    expect(fields).toEqual({ itemId: proposalId, approve: true, estimateHours: 3, range, decision: { scopeConfirmed: false, impactKey: '[8,"2026-11-24","2026-11-25",11,"2026-11-24","2026-11-25"]' } });
    expect(fields.decision).not.toHaveProperty("scopeReason");
  });

  it("preserves explicit estimate/range edits while deriving the impact key from actual parent and siblings", async () => {
    const fields = await createOperationContext(admin).hydrate("approveProposalAction", { itemId: proposalId, approve: true, estimateHours: "4", range: { plannedFinishDate: "2026-11-26" }, decision: { scopeConfirmed: true, scopeReason: "Accept follow-up", title: "Edited title" } });
    expect(fields.range).toEqual({ plannedStartDate: "2026-11-24", plannedFinishDate: "2026-11-26" });
    expect(fields.decision).toEqual({ scopeConfirmed: true, scopeReason: "Accept follow-up", title: "Edited title", impactKey: '[8,"2026-11-24","2026-11-25",12,"2026-11-24","2026-11-26"]' });
  });

  it("asks explicit scope acceptance and a reason with the real hours and date impact", async () => {
    const context = createOperationContext(admin);
    const fields = await context.hydrate("approveProposalAction", { itemId: proposalId, approve: true });
    const missing = await context.requirements("approveProposalAction", fields);
    expect(missing.map(issue => issue.field)).toEqual(["decision.scopeConfirmed", "decision.scopeReason"]);
    expect(missing[0].message).toMatch(/8 h.*11 h/);
    expect(missing[0].message).toContain("2026-11-24");
    expect(missing[0].message).toContain("2026-11-25");
    expect(await context.requirements("approveProposalAction", { ...fields, decision: { ...(fields.decision as object), scopeConfirmed: true, scopeReason: "Accept new scope" } })).toEqual([]);
  });

  it("does not ask for scope acceptance when a first split stays within the existing plan", async () => {
    db.models.WorkItem.rows = db.models.WorkItem.rows.filter(row => row._id !== childId);
    const context = createOperationContext(admin);
    const fields = await context.hydrate("approveProposalAction", { itemId: proposalId, approve: true });
    expect(fields.decision).toEqual({ impactKey: '[8,"2026-11-24","2026-11-25",8,"2026-11-24","2026-11-25"]' });
    expect(await context.requirements("approveProposalAction", fields)).toEqual([]);
  });

  it("fills the existing estimate for rejection without asking approval-only questions or computing impact", async () => {
    const context = createOperationContext(admin);
    const fields = await context.hydrate("approveProposalAction", { itemId: proposalId, approve: false, note: "Duplicate request" });
    expect(fields).toEqual({ itemId: proposalId, approve: false, note: "Duplicate request", estimateHours: 3 });
    expect(await context.requirements("approveProposalAction", fields)).toEqual([]);
    expect(db.models.WorkItem.find).not.toHaveBeenCalled();
  });

  it("withholds the impact key until a valid complete estimate/range exists", async () => {
    db.models.WorkItem.rows[0].plannedStartDate = null;
    db.models.WorkItem.rows[0].plannedFinishDate = null;
    const context = createOperationContext(admin);
    const fields = await context.hydrate("approveProposalAction", { itemId: proposalId, approve: true, estimateHours: 0, decision: { impactKey: "forged" } });
    expect(fields.estimateHours).toBe(0);
    expect(fields.decision).not.toHaveProperty("impactKey");
    expect(await context.requirements("approveProposalAction", fields)).toEqual([]);
  });

  it("invalidates the frozen preview when approved siblings or the original baseline change", async () => {
    const context = createOperationContext(admin);
    const fields = await context.hydrate("approveProposalAction", { itemId: proposalId, approve: true });
    const before = await context.inspect("approveProposalAction", fields);
    db.models.WorkItem.rows[2].estimateHours = 9;
    expect((await context.inspect("approveProposalAction", fields)).fingerprint).not.toBe(before.fingerprint);
    db.models.WorkItem.rows[2].estimateHours = 8;
    db.models.WorkItem.rows[1].originalPlan = { estimateHours: 7, ...range };
    expect((await context.inspect("approveProposalAction", fields)).fingerprint).not.toBe(before.fingerprint);
  });

  it("asks again when a previous scope acceptance refers to a different impact", async () => {
    const context = createOperationContext(admin);
    const accepted = await context.hydrate("approveProposalAction", { itemId: proposalId, approve: true, decision: { scopeConfirmed: true, scopeReason: "Accept new scope" } });
    db.models.WorkItem.rows[2].estimateHours = 9;
    const refreshed = await context.hydrate("approveProposalAction", accepted);
    expect(refreshed.decision).toMatchObject({ scopeConfirmed: false, scopeReason: "Accept new scope", impactKey: '[9,"2026-11-24","2026-11-25",12,"2026-11-24","2026-11-25"]' });
    expect((await context.requirements("approveProposalAction", refreshed)).map(issue => issue.field)).toEqual(["decision.scopeConfirmed"]);
  });
});


describe("domain-aware draft requirements", () => {
  it("blocks a duplicate project code before confirmation", async () => {
    db.models.Project.rows = [{ ...project, code: "DEMO" }];
    expect(await createOperationContext(admin).requirements("createProjectAction", { code: "demo" })).toEqual([{ field: "code", message: expect.stringMatching(/DEMO.*already used/i) }]);
    expect(await createOperationContext(admin).requirements("createProjectAction", { code: "NEW" })).toEqual([]);
  });
  it.each([["deadline", "2020-01-01"], ["startDate", "2027-01-01"]])("blocks invalid changed project %s", async (field, to) => {
    db.models.Project.rows = [{ ...project, startDate: "2026-11-01", deadline: "2026-12-31" }];
    expect(await createOperationContext(admin).requirements("changeProjectDateAction", { projectId, field, to })).toEqual([{ field: "to", message: expect.stringMatching(/deadline.*on or after.*start/i) }]);
  });
  it("explains how to fix a task assignee outside project membership", async () => {
    db.models.Project.rows = [project];
    db.models.User.rows.push({ _id: otherId, name: "Aanchal", isActive: true });
    expect(await createOperationContext(admin).requirements("createItemAction", { projectId, assigneeId: otherId })).toContainEqual({ field: "assigneeId", message: expect.stringMatching(/Aanchal.*add.*project.*first/i) });
  });
  it("blocks task dates outside project bounds", async () => {
    db.models.Project.rows = [{ ...project, startDate: "2026-11-01", deadline: "2026-12-31" }];
    expect(await createOperationContext(admin).requirements("createItemAction", { projectId, assigneeId: ownerId, sprintId: otherId, plannedStartDate: "2027-03-01", plannedFinishDate: "2027-03-02" })).toContainEqual({ field: "plannedFinishDate", message: expect.stringMatching(/2026-11-01.*2026-12-31/) });
  });
  it("checks the owning project when editing an existing task", async () => {
    db.models.Project.rows = [project];
    db.models.WorkItem.rows = [{ ...item, projectId }];
    db.models.User.rows.push({ _id: otherId, name: "Aanchal", isActive: true });
    expect(await createOperationContext(admin).requirements("updateItemAction", { itemId, assigneeId: otherId })).toContainEqual({ field: "assigneeId", message: expect.stringMatching(/add.*project.*first/i) });
  });
  it("offers a first sprint when a project has none", async () => {
    db.models.Project.rows = [project];
    db.models.Sprint.rows = [];
    expect(await createOperationContext(admin).requirements("createItemAction", { projectId })).toContainEqual({ field: "sprintId", message: expect.stringMatching(/Launch.*no sprints.*create.*Sprint 1.*start date.*end date.*calculated/i) });
  });
  it("adds members without removing unrelated members and describes the changes", async () => {
    db.models.Project.rows = [project];
    db.models.User.rows.push({ _id: otherId, name: "Aanchal", isActive: true });
    const context = createOperationContext(admin);
    const fields = await context.hydrate("updateProjectAction", { projectId, addMemberIds: [otherId] });
    expect(fields.memberIds).toEqual([ownerId, otherId]);
    expect(fields).not.toHaveProperty("addMemberIds");
    expect((await context.inspect("updateProjectAction", fields)).details).toContainEqual({ label: "Members added", value: "Aanchal" });
    expect((await context.inspect("updateProjectAction", fields)).details).toContainEqual({ label: "Members kept", value: "Admin" });
  });
  it("removes only requested members", async () => {
    db.models.Project.rows = [{ ...project, memberIds: [ownerId, otherId] }];
    const fields = await createOperationContext(admin).hydrate("updateProjectAction", { projectId, removeMemberIds: [otherId] });
    expect(fields.memberIds).toEqual([ownerId]);
    expect(fields).not.toHaveProperty("removeMemberIds");
  });
});

it("blocks a task whose sprint calendar or capacity validator rejects its otherwise valid fields", async () => {
  db.models.Project.rows = [{ ...project, startDate: "2026-11-01", deadline: "2026-12-31" }];
  db.validateItemSchedule.mockRejectedValue(new UserError("The estimate exceeds the assignee's 8 h capacity in these development dates."));
  expect(await createOperationContext(admin).requirements("createItemAction", { ...item, projectId, title: "New task" })).toContainEqual({ field: "plannedFinishDate", message: expect.stringMatching(/8 h capacity/) });
});

it("preserves malformed membership deltas for clarification instead of silently dropping them", async () => {
  db.models.Project.rows = [project];
  const fields = await createOperationContext(admin).hydrate("updateProjectAction", { projectId, removeMemberIds: ["unknown-person"] });
  expect(fields.removeMemberIds).toEqual(["unknown-person"]);
});

describe("parent sprint move preview", () => {
  const nextSprint = "555555555555555555555555";
  const childId = "666666666666666666666666";
  function movingParent() {
    db.models.Project.rows = [{ ...project, startDate: "2026-11-01", deadline: "2026-12-31" }];
    db.models.Sprint.rows = [{ _id: otherId, projectId, name: "Old sprint", workingDates: buildSprintDates("2026-11-24", [1, 2, 3, 4, 5], []) }, { _id: nextSprint, projectId, name: "Next sprint", workingDates: buildSprintDates("2026-12-08", [1, 2, 3, 4, 5], []) }];
    db.models.WorkItem.rows = [{ ...item, projectId, parentId: null }, { ...item, _id: childId, parentId: itemId, projectId, isProposed: false }];
    return { ...item, itemId, projectId, sprintId: nextSprint, rescheduleSubtasks: false };
  }
  it("requires explicit consent before shifting approved subtasks", async () => {
    const fields = movingParent();
    expect(await createOperationContext(admin).requirements("updateItemAction", fields)).toContainEqual({ field: "rescheduleSubtasks", message: expect.stringMatching(/confirm.*shift.*subtask/i) });
  });
  it("previews each shifted child's authoritative schedule failure", async () => {
    const fields = { ...movingParent(), rescheduleSubtasks: true };
    db.validateItemSchedule.mockRejectedValue(new UserError("The estimate exceeds the assignee's 0 h capacity in these development dates."));
    expect(await createOperationContext(admin).requirements("updateItemAction", fields)).toContainEqual({ field: "sprintId", message: expect.stringMatching(/Fix input.*0 h capacity/) });
  });
  it("asks for a compatible sprint when a child exceeds a shorter target Development window", async () => {
    const fields = { ...movingParent(), rescheduleSubtasks: true };
    db.models.Sprint.rows[1] = { _id: nextSprint, projectId, name: "Short", workingDates: ["2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-14"], durationDays: 5, developmentDays: 1, qaDays: 4, deploymentDays: 0 };
    await expect(createOperationContext(admin).requirements("updateItemAction", fields)).resolves.toContainEqual({ field: "sprintId", message: expect.stringMatching(/Fix input.*Development/i) });
  });
  it("leaves unchanged parent metadata editable when child capacity has changed", async () => {
    const fields = { ...movingParent(), sprintId: otherId };
    db.validateItemSchedule.mockRejectedValue(new UserError("Capacity changed"));
    expect(await createOperationContext(admin).requirements("updateItemAction", fields)).toEqual([]);
    expect(db.validateItemSchedule).not.toHaveBeenCalled();
  });
});
