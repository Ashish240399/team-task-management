import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({
  adminActor: vi.fn(), logout: vi.fn(), dailyWorkReport: vi.fn(), notificationsFor: vi.fn(), timesheet: vi.fn(), scorecard: vi.fn(), projectReport: vi.fn(), projectPlan: vi.fn(), auditLog: vi.fn(), workloadNext2Weeks: vi.fn(), getItemDetailAction: vi.fn(), getRunningTimerAction: vi.fn(),
}));
vi.mock("@/server/auth", () => ({ adminActor: mocks.adminActor, logout: mocks.logout, UserError: class UserError extends Error {} }));
vi.mock("@/server/queries", () => ({ dailyWorkReport: mocks.dailyWorkReport, notificationsFor: mocks.notificationsFor }));
vi.mock("@/server/insights", () => ({ timesheet: mocks.timesheet, scorecard: mocks.scorecard, projectReport: mocks.projectReport, projectPlan: mocks.projectPlan, auditLog: mocks.auditLog, workloadNext2Weeks: mocks.workloadNext2Weeks }));
vi.mock("@/app/actions/projects", () => Object.fromEntries(["createProjectAction", "updateProjectAction", "changeProjectDateAction", "deleteProjectAction"].map(id => [id, vi.fn()])));
vi.mock("@/app/actions/sprints", () => Object.fromEntries(["sprintChoicesAction", "saveSprintAction", "deleteSprintAction"].map(id => [id, vi.fn()])));
vi.mock("@/app/actions/items", () => Object.fromEntries(["createItemAction", "updateItemAction", "proposeTaskAction", "proposeSubtaskAction", "approveProposalAction", "addCommentAction", "editCommentAction", "deleteCommentAction", "deleteItemAction"].map(id => [id, vi.fn()])));
vi.mock("@/app/actions/planning", () => Object.fromEntries(["previewChangeRequestAction", "applyChangeRequestAction", "reorderQueueAction", "setBlockedByAction"].map(id => [id, vi.fn()])));
vi.mock("@/app/actions/work", () => ({ ...Object.fromEntries(["startTimerAction", "setBranchAction", "pauseTimerAction", "completeAction", "startQaAction", "finishTestingAction", "raiseDependencyAction", "dependencyAction", "overrideStatusAction"].map(id => [id, vi.fn()])), getItemDetailAction: mocks.getItemDetailAction, getRunningTimerAction: mocks.getRunningTimerAction }));
vi.mock("@/app/actions/issues", () => Object.fromEntries(["createIssueAction", "issueAction", "issueCommentAction"].map(id => [id, vi.fn()])));
vi.mock("@/app/actions/time", () => Object.fromEntries(["addManualEntryAction", "requestCorrectionAction", "decideManualEntryAction", "decideCorrectionAction", "adminEditLogAction", "markReviewedAction"].map(id => [id, vi.fn()])));
vi.mock("@/app/actions/users", () => Object.fromEntries(["generatePasswordAction", "createUserAction", "updateUserAction", "revealPasswordAction", "resetPasswordAction", "setActiveAction", "unlockAction", "forceLogoutAction", "changeOwnCredentialsAction"].map(id => [id, vi.fn()])));
vi.mock("@/app/actions/admin", () => Object.fromEntries(["addLeaveAction", "deleteLeaveAction", "updateSettingsAction", "setWorkDaysAction", "convertDependencyAction", "fixCommitLinkAction"].map(id => [id, vi.fn()])));
vi.mock("@/app/actions/notifications", () => Object.fromEntries(["markReadAction", "unreadCountAction"].map(id => [id, vi.fn()])));

import { capabilities } from "./capabilities";
import { adminOperations, findAdminOperation, listOperationSummaries } from "./operations";
import { createCommandService } from "./commands";
import { normalizeOperationInput, OperationInputError } from "./operation-input";

const userId = "aaaaaaaaaaaaaaaaaaaaaaaa", projectId = "bbbbbbbbbbbbbbbbbbbbbbbb";
const admin = { id: userId, name: "Admin", username: "admin", roles: ["admin"], isAdmin: true, isQa: false, capacityHoursPerDay: 8 };
const sample = { value: 1, sample: 1 };
const metrics = { estimateAccuracy: sample, withinEstimateRate: sample, qaFirstPassRate: sample, avgSubmissionsToPass: sample, reworkHours: 0, blockedHours: 0, responsiveness: { ackHours: 0, deliverHours: 0, sample: 1 }, timesCausedBlock: 0, utilization: 100, throughput: { items: 1, hours: 1 }, password: "NEVER_RETURN" };
function operation(id: string) {
  const definition = findAdminOperation(id);
  expect(definition, `${id} needs an executable adapter`).toBeDefined();
  return definition!;
}
beforeEach(() => { vi.clearAllMocks(); mocks.adminActor.mockResolvedValue(admin); });

describe("executable Admin operation registry", () => {
  it.each(adminOperations.map(adapter => ({ id: adapter.id })))("$id describes inputs without requiring optional, defaulted or secure fields", ({ id }) => {
    const commands = createCommandService({ identity: { userId, sessionHash: "session" }, authorize: mocks.adminActor, operations: adminOperations,
      repository: { current: vi.fn(), get: vi.fn(), save: vi.fn(), claim: vi.fn(), finish: vi.fn() }, context: { hydrate: vi.fn(), inspect: vi.fn() } });
    const contract = commands.describe(id).schema;
    const required = contract.required ?? [];
    for (const [key, field] of Object.entries(operation(id).schema.shape)) {
      if (field.safeParse(undefined).success || operation(id).secretFields.includes(key)) expect(required, `${id}.${key} must not be requested`).not.toContain(key);
    }
  });

  it("retains numeric constraints while advertising defaults as optional inputs", () => {
    const commands = createCommandService({ identity: { userId, sessionHash: "session" }, authorize: mocks.adminActor, operations: adminOperations,
      repository: { current: vi.fn(), get: vi.fn(), save: vi.fn(), claim: vi.fn(), finish: vi.fn() }, context: { hydrate: vi.fn(), inspect: vi.fn() } });
    const schema = commands.describe("createItemAction").schema;
    expect(schema.properties?.estimateHours).toMatchObject({ type: "number", maximum: 500 });
    expect(schema.required).not.toEqual(expect.arrayContaining(["description", "qaRequired", "rescheduleSubtasks"]));
    const changeSchema = commands.describe("applyChangeRequestAction").schema;
    const nested = changeSchema.properties?.changes as { items: { oneOf: { required?: string[] }[] } };
    expect(nested.items.oneOf[0].required).not.toContain("tempId");
  });

  it.each(["previewChangeRequestAction", "applyChangeRequestAction"])("%s generates temporary row keys instead of asking the Admin", id => {
    const input = { changes: [{ kind: "add", title: "New task" }, { kind: "add", tempId: "assistant-add-1", title: "Other task" }] };
    const normalized = normalizeOperationInput(operation(id), input);
    const rows = normalized.changes as { tempId: string }[];
    expect(rows[0].tempId).toBeTruthy();
    expect(rows[0].tempId).not.toBe(rows[1].tempId);
    expect(rows[1].tempId).toBe("assistant-add-1");
    expect(normalizeOperationInput(operation(id), input)).toEqual(normalized);
    expect(input.changes[0]).not.toHaveProperty("tempId");
  });

  it.each([
    { id: "createIssueAction", fields: { itemId: projectId, title: "Broken button" }, defaults: { description: "", severity: "medium" } },
    { id: "saveSprintAction", fields: { projectId, name: "Sprint 1", startDate: "2026-11-26" }, defaults: { rescheduleWork: false } },
    { id: "createUserAction", fields: { name: "Sam", username: "sam", roles: ["member"] }, defaults: { capacityHoursPerDay: 8 } },
    { id: "addLeaveAction", fields: { userId: null, from: "2026-11-26", to: "2026-11-26" }, defaults: { note: "" } },
    { id: "generatePasswordAction", fields: {}, defaults: {} },
    { id: "exportData", fields: {}, defaults: {} },
    { id: "markReadAction", fields: {}, defaults: {} },
    { id: "pauseTimerAction", fields: { itemId: projectId }, defaults: {} },
  ])("$id asks no extra questions when its actual UI inputs are complete", async ({ id, fields, defaults }) => {
    const commands = createCommandService({ identity: { userId, sessionHash: "session" }, authorize: mocks.adminActor, operations: adminOperations,
      repository: { current: vi.fn(), get: vi.fn(), save: vi.fn(), claim: vi.fn(), finish: vi.fn() }, context: { hydrate: async (_op, f) => f, inspect: async () => ({ fingerprint: "state", labels: {} }) } });
    const draft = await commands.prepare(projectId, id, fields);
    expect(draft.status).toBe("ready");
    expect(draft.missing).toEqual([]);
    expect(draft.fields).toMatchObject(defaults);
  });

  it("asks for reference names and preserves conditional business questions", async () => {
    const commands = createCommandService({ identity: { userId, sessionHash: "session" }, authorize: mocks.adminActor, operations: adminOperations,
      repository: { current: vi.fn(), get: vi.fn(), save: vi.fn(), claim: vi.fn(), finish: vi.fn() }, context: { hydrate: async (_op, f) => f, inspect: async () => ({ fingerprint: "state", labels: {} }) } });
    const missingTarget = await commands.prepare(projectId, "deleteItemAction", {});
    expect(missingTarget.missing).toEqual([{ field: "itemId", message: "What is the task or subtask title?" }]);
    const conditional = await commands.prepare(projectId, "dependencyAction", { dependencyId: projectId, action: "deliver" });
    expect(conditional.missing).toEqual([{ field: "note", message: "Add a note about what you delivered" }]);
    const commit = await commands.prepare(projectId, "fixCommitLinkAction", { submissionId: projectId, url: "https://github.com/a/b/commit/1234567" });
    expect(commit.missing).toEqual([{ field: "commitIndex", message: "What is the existing commit link to correct?" }]);
  });

  it.each(adminOperations.map(adapter => ({ id: adapter.id })))("$id sends unknown fields back for contract repair before hydration or execution", async ({ id }) => {
    const hydrate = vi.fn(); const save = vi.fn();
    const commands = createCommandService({ identity: { userId, sessionHash: "session" }, authorize: mocks.adminActor, operations: adminOperations,
      repository: { current: vi.fn(), get: vi.fn(), save, claim: vi.fn(), finish: vi.fn() }, context: { hydrate, inspect: vi.fn() } });
    await expect(commands.prepare(projectId, id, { inventedField: true })).rejects.toBeInstanceOf(OperationInputError);
    expect(hydrate).not.toHaveBeenCalled(); expect(save).not.toHaveBeenCalled();
    if (operation(id).readOnly) await expect(commands.query(id, { inventedField: true })).rejects.toBeInstanceOf(OperationInputError);
  });
  it.each([
    { id: "createProjectAction", fields: { startDate: "2026-11-26T00:00:00.000Z", deadline: "2026-12-10T00:00:00.000Z" }, expected: { startDate: "2026-11-26", deadline: "2026-12-10" } },
    { id: "changeProjectDateAction", fields: { to: "2026-11-26T00:00:00.000Z" }, expected: { to: "2026-11-26" } },
    { id: "raiseDependencyAction", fields: { neededBy: "2026-11-26T00:00:00.000Z" }, expected: { neededBy: "2026-11-26" } },
    ...["saveSprintAction"].map(id => ({ id, fields: { startDate: "2026-11-26T00:00:00.000Z" }, expected: { startDate: "2026-11-26" } })),
    ...["createItemAction", "updateItemAction", "proposeTaskAction", "proposeSubtaskAction", "convertDependencyAction"].map(id => ({ id, fields: { plannedStartDate: "2026-11-26T00:00:00.000Z", plannedFinishDate: "2026-11-27T00:00:00.000Z" }, expected: { plannedStartDate: "2026-11-26", plannedFinishDate: "2026-11-27" } })),
    { id: "approveProposalAction", fields: { range: { plannedStartDate: "2026-11-26T00:00:00.000Z", plannedFinishDate: "2026-11-27T00:00:00.000Z" } }, expected: { range: { plannedStartDate: "2026-11-26", plannedFinishDate: "2026-11-27" } } },
    ...["previewChangeRequestAction", "applyChangeRequestAction"].map(id => ({ id, fields: { changes: [{ kind: "add", plannedStartDate: "2026-11-26T00:00:00.000Z", plannedFinishDate: "2026-11-27T00:00:00.000Z" }] }, expected: { changes: [{ kind: "add", tempId: "assistant-add-1", plannedStartDate: "2026-11-26", plannedFinishDate: "2026-11-27" }] } })),
    ...["addManualEntryAction", "requestCorrectionAction", "adminEditLogAction", "dailyReport", "exportDailyReportCsv"].map(id => ({ id, fields: { date: "2026-11-26T00:00:00.000Z" }, expected: { date: "2026-11-26" } })),
    ...["addLeaveAction", "timesheet", "teamScorecard", "exportTimesheetCsv", "exportTeamScorecardCsv"].map(id => ({ id, fields: { from: "2026-11-26T00:00:00.000Z", to: "2026-11-27T00:00:00.000Z" }, expected: { from: "2026-11-26", to: "2026-11-27" } })),
  ])("$id normalizes its actual calendar contract without changing the source input", ({ id, fields, expected }) => {
    const before = structuredClone(fields);
    expect(normalizeOperationInput(operation(id), fields)).toEqual(expected);
    expect(fields).toEqual(before);
  });
  it.each([
    { id: "approveProposalAction", fields: { range: { unexpectedDate: "2026-11-26" } }, path: "range.unexpectedDate" },
    { id: "applyChangeRequestAction", fields: { changes: [{ kind: "add", unexpectedDate: "2026-11-26" }] }, path: "changes.0.unexpectedDate" },
    { id: "applyChangeRequestAction", fields: { changes: [{ kind: "add", priority: "invalid", unexpectedDate: "2026-11-26" }] }, path: "changes.0.unexpectedDate" },
    { id: "completeAction", fields: { commits: [{ url: "https://github.com/a/b/commit/1234567", unexpected: true }] }, path: "commits.0.unexpected" },
  ])("$id reports nested contract errors for repair", ({ id, fields, path }) => {
    try { normalizeOperationInput(operation(id), fields); throw new Error("Expected contract error"); }
    catch (error) { expect(error).toBeInstanceOf(OperationInputError); expect((error as OperationInputError).issues).toEqual(expect.arrayContaining([expect.objectContaining({ field: path })])); }
  });
  it.each([{ kind: "create", unexpectedDate: "2026-11-26" }, { unexpectedDate: "2026-11-26" }])("returns invalid or missing union selectors to the model for contract repair: %j", change => {
    expect(() => normalizeOperationInput(operation("applyChangeRequestAction"), { changes: [change] })).toThrow(OperationInputError);
  });
  it("preserves an explicitly empty optional dependency date despite overlapping string variants", () => {
    const fields = { itemId: projectId, providerId: userId, description: "Need API spec", neededBy: "", keepWorking: false };
    expect(operation("raiseDependencyAction").schema.safeParse(fields).success).toBe(true);
    expect(normalizeOperationInput(operation("raiseDependencyAction"), fields)).toEqual(fields);
  });
  it("covers every authenticated exported action and listed capability", () => {
    const directory = resolve(process.cwd(), "src/app/actions");
    // Presence confirmation is deliberately excluded: an assistant cannot attest that someone is working.
    const humanOnly = new Set(["loginAction", "confirmTimerAction"]);
    const actionIds = readdirSync(directory).filter(name => name.endsWith(".ts")).flatMap(name => [...readFileSync(resolve(directory, name), "utf8").matchAll(/export async function (\w+)/g)].map(match => match[1])).filter(id => !humanOnly.has(id));
    for (const id of [...actionIds, ...capabilities.map(capability => capability.id)]) {
      const adapter = operation(id);
      expect(typeof adapter.execute === "function" || adapter.mode === "browser", id).toBe(true);
    }
    expect(findAdminOperation("loginAction")).toBeUndefined();
    expect(findAdminOperation("confirmTimerAction")).toBeUndefined();
    expect(findAdminOperation("inventedAction")).toBeUndefined();
  });

  it("has unique IDs, object contracts and strict top-level fields", () => {
    expect(new Set(adminOperations.map(operation => operation.id)).size).toBe(adminOperations.length);
    for (const adapter of adminOperations) {
      expect(adapter.schema.shape).toBeDefined();
      const result = adapter.schema.safeParse({ unexpected: true });
      expect(result.success, adapter.id).toBe(false);
      if (!result.success) expect(result.error.issues.some(issue => issue.code === "unrecognized_keys" && issue.keys.includes("unexpected")), adapter.id).toBe(true);
    }
    expect(Object.isFrozen(adminOperations)).toBe(true);
  });

  it("lists safe operation metadata without executable functions or secret values", () => {
    expect(listOperationSummaries()).toEqual(expect.arrayContaining([{ id: "dailyReport", title: "View daily work report", mode: "action", readOnly: true }]));
    expect(JSON.stringify(listOperationSummaries())).not.toContain("schema");
  });

  it.each([
    { id: "exportDailyReportCsv", fields: { userId, date: "2026-11-24" } },
    { id: "exportTimesheetCsv", fields: { from: "2026-11-01", to: "2026-11-24", userId } },
    { id: "exportTeamScorecardCsv", fields: { from: "2026-11-01", to: "2026-11-24" } },
    { id: "exportProjectItemsCsv", fields: { projectId } },
    { id: "exportQaLoopsCsv", fields: { projectId } },
    { id: "exportProjectIssuesCsv", fields: { projectId } },
  ])("$id exposes a strict browser CSV command without passing file contents through queries", async ({ id, fields }) => {
    const adapter = operation(id);
    expect(adapter.mode).toBe("browser");
    expect(adapter.browser).toBe("csv");
    expect(adapter.execute).toBeUndefined();
    expect(adapter.schema.safeParse(fields).success).toBe(true);
    expect(adapter.schema.safeParse({ ...fields, filename: "chosen.csv" }).success).toBe(false);
    expect(adapter.schema.safeParse({}).success).toBe(false);
    const commands = createCommandService({ identity: { userId, sessionHash: "session" }, authorize: mocks.adminActor, operations: adminOperations, repository: { current: vi.fn(), get: vi.fn(), save: vi.fn(), claim: vi.fn(), finish: vi.fn() }, context: { hydrate: async (_operation, values) => values, inspect: async () => ({ fingerprint: "state", labels: {} }) } });
    await expect(commands.query(id, fields)).rejects.toThrow(/requires a reviewed command/i);
  });

  it("lists only the current Admin's notifications with filtering and bounded pagination", async () => {
    mocks.notificationsFor.mockResolvedValue([...Array.from({ length: 25 }, (_, index) => ({ id: `${index}`, type: "assigned", text: `Notice ${index}`, href: `/items/${projectId}`, isRead: false, createdAt: "2026-11-24", password: "NEVER_RETURN" })), { id: "read", type: "assigned", text: "Already read", href: null, isRead: true, createdAt: "2026-11-24", password: "NEVER_RETURN" }]);
    const result = await operation("listNotificationsAction").execute!({ isRead: false, page: 2 });
    expect(mocks.notificationsFor).toHaveBeenCalledExactlyOnceWith(admin);
    expect(result).toMatchObject({ ok: true, data: { notifications: { results: [{ id: "20" }, { id: "21" }, { id: "22" }, { id: "23" }, { id: "24" }], total: 25, page: 2, hasMore: false } } });
    expect(JSON.stringify(result)).not.toContain("NEVER_RETURN");
    expect(operation("listNotificationsAction").readOnly).toBe(true);
    expect(operation("listNotificationsAction").schema.safeParse({ userId }).success).toBe(false);
  });

  it("reads a daily report with fresh Admin authorization and projects bounded data", async () => {
    mocks.dailyWorkReport.mockResolvedValue({ user: { id: userId, name: "Teammate", password: "NEVER_RETURN" }, date: "2026-11-24", dayStart: "2026-11-24T00:00:00Z", report: { workedMin: 60, breakMin: 5, breakCount: 1, capacityMin: 480, utilizationPct: 13, firstStart: null, lastStop: null, breaksByReason: {}, breaks: [], perTask: Array.from({ length: 25 }, (_, index) => ({ workItemId: projectId, title: `Task ${index}`, projectCode: "APP", projectId, minutes: 60, password: "NEVER_RETURN" })) }, segments: [], password: "NEVER_RETURN" });
    const result = await operation("dailyReport").execute!({ userId, date: "2026-11-24" });
    expect(mocks.dailyWorkReport).toHaveBeenCalledExactlyOnceWith(admin, userId, "2026-11-24");
    expect(result).toMatchObject({ ok: true, data: { user: { id: userId, name: "Teammate" }, report: { workedMin: 60 }, tasks: { results: expect.any(Array), total: 25, hasMore: true } } });
    if (result.ok) expect((result.data as { tasks: { results: unknown[] } }).tasks.results).toHaveLength(20);
    expect(JSON.stringify(result)).not.toContain("NEVER_RETURN");
    expect(mocks.adminActor).toHaveBeenCalledTimes(1);
  });

  it("passes timesheet range and optional person filter without exposing calendar internals", async () => {
    mocks.timesheet.mockResolvedValue({ days: ["2026-11-24"], rows: [{ userId, name: "Teammate", totalMin: 60, capacityMin: 480, cells: [{ date: "2026-11-24", minutes: 60, capacityMin: 480, short: true, password: "NEVER_RETURN" }], password: "NEVER_RETURN" }], dayTotals: [60], grandTotal: 60, password: "NEVER_RETURN" });
    const result = await operation("timesheet").execute!({ from: "2026-11-24", to: "2026-11-25", userId });
    expect(mocks.timesheet).toHaveBeenCalledExactlyOnceWith(admin, "2026-11-24", "2026-11-25", userId);
    expect(result).toMatchObject({ ok: true, data: { grandTotal: 60, people: { results: [{ userId, name: "Teammate", totalMin: 60 }] } } });
    expect(JSON.stringify(result)).not.toContain("NEVER_RETURN");
  });

  it("projects scorecard metrics and bounds people with explicit pagination", async () => {
    mocks.scorecard.mockResolvedValue({ prevFrom: "2026-10-01", prevTo: "2026-10-31", rows: Array.from({ length: 25 }, (_, index) => ({ id: `${index}`, name: `Person ${index}`, roles: ["member"], current: metrics, previous: metrics, password: "NEVER_RETURN" })) });
    const result = await operation("teamScorecard").execute!({ from: "2026-11-01", to: "2026-11-24", page: 2 });
    expect(mocks.scorecard).toHaveBeenCalledExactlyOnceWith("2026-11-01", "2026-11-24");
    expect(result).toMatchObject({ ok: true, data: { people: { results: [{ id: "20" }, { id: "21" }, { id: "22" }, { id: "23" }, { id: "24" }], total: 25, page: 2, hasMore: false } } });
    expect(JSON.stringify(result)).not.toContain("NEVER_RETURN");
  });

  it("reads project report and baselines with fresh actor and bounded projections", async () => {
    mocks.projectReport.mockResolvedValue({ project: { id: projectId, name: "App", code: "APP", password: "NEVER_RETURN" }, rows: [{ id: userId, title: "Ship", status: "done", assignee: "Teammate", sprintId: userId, sprintName: "Sprint", estimateMin: 60, actualMin: 60, variancePct: 0, qaFails: 0, password: "NEVER_RETURN" }], loop: [], late: {}, issues: [], password: "NEVER_RETURN" });
    mocks.projectPlan.mockResolvedValue({ today: "2026-11-24", finish: "2026-11-25", health: "on_track", items: {}, changeRequests: [], baselines: [{ id: userId, version: 1, totalHours: 1, projectedFinish: "2026-11-25", createdAt: "2026-11-24", deadline: "2026-12-01", items: [{ password: "NEVER_RETURN" }] }] });
    const result = await operation("projectReport").execute!({ projectId });
    expect(mocks.projectReport).toHaveBeenCalledExactlyOnceWith(admin, projectId);
    expect(mocks.projectPlan).toHaveBeenCalledExactlyOnceWith(admin, projectId);
    expect(result).toMatchObject({ ok: true, data: { project: { id: projectId }, baselines: { results: [{ version: 1, totalHours: 1 }] } } });
    expect(JSON.stringify(result)).not.toContain("NEVER_RETURN");
  });

  it("passes the audit filter and excludes raw change values that can contain credentials", async () => {
    mocks.auditLog.mockResolvedValue({ page: 2, pages: 3, entities: ["credential"], rows: [{ id: userId, actor: "Admin", entity: "credential", entityId: userId, target: "Teammate", action: "reset", at: "2026-11-24", changes: [{ field: "password", before: "NEVER_RETURN", after: "NEVER_RETURN" }], password: "NEVER_RETURN" }] });
    const result = await operation("auditLog").execute!({ entity: "credential", page: 2 });
    expect(mocks.auditLog).toHaveBeenCalledExactlyOnceWith({ entity: "credential", page: 2 });
    expect(result).toMatchObject({ ok: true, data: { page: 2, pages: 3, entries: { results: [{ action: "reset", entity: "credential" }] } } });
    expect(JSON.stringify(result)).not.toContain("NEVER_RETURN");
  });

  it("projects workload numbers and optional user filter", async () => {
    mocks.workloadNext2Weeks.mockResolvedValue([{ id: userId, name: "Teammate", remainingHours: 4, capacityHours: 80, pct: 5, over: false, laterHours: 0, password: "NEVER_RETURN" }, { id: projectId, name: "Other", remainingHours: 0, capacityHours: 80, pct: 0, over: false, laterHours: 0 }]);
    const result = await operation("workload").execute!({ userId });
    expect(mocks.workloadNext2Weeks).toHaveBeenCalledExactlyOnceWith();
    expect(result).toMatchObject({ ok: true, data: { people: { results: [{ id: userId, remainingWorkHours: 4, availableCapacityHours: 76, utilizationPercent: 5 }], total: 1 } } });
    expect(JSON.stringify(result)).not.toContain("NEVER_RETURN");
  });

  it.each([
    { id: "dailyReport", input: { userId, date: "2026-02-30" } },
    { id: "dailyReport", input: { userId: "bad", date: "2026-11-24" } },
    { id: "timesheet", input: { from: "2026-11-25", to: "2026-11-24" } },
    { id: "timesheet", input: { from: "2020-01-01", to: "2026-01-01" } },
    { id: "teamScorecard", input: { from: "2026-11-01", to: "2026-11-24", page: 0 } },
    { id: "projectReport", input: { projectId: "invalid" } },
    { id: "auditLog", input: { entity: { $ne: "user" } } },
    { id: "auditLog", input: { entity: "anything" } },
    { id: "workload", input: { userId, secret: true } },
  ])("$id rejects invalid report inputs before authorization or data access", async ({ id, input }) => {
    await expect(operation(id).execute!(input)).rejects.toThrow();
    expect(mocks.adminActor).not.toHaveBeenCalled();
  });

  it("reauthorizes every report execution before touching report services", async () => {
    const { UserError } = await import("@/server/auth");
    mocks.adminActor.mockRejectedValue(new UserError("Admin access required."));
    await expect(operation("dailyReport").execute!({ userId, date: "2026-11-24" })).resolves.toEqual({ ok: false, error: "Admin access required." });
    expect(mocks.dailyWorkReport).not.toHaveBeenCalled();
  });

  it("registers read action wrappers that preserve existing action results", async () => {
    mocks.getItemDetailAction.mockResolvedValue({ ok: false, error: "Not found." });
    mocks.getRunningTimerAction.mockResolvedValue({ ok: true, data: null });
    await expect(operation("getItemDetailAction").execute!({ itemId: projectId })).resolves.toEqual({ ok: false, error: "Not found." });
    await expect(operation("getRunningTimerAction").execute!({})).resolves.toEqual({ ok: true, data: null });
    expect(mocks.getItemDetailAction).toHaveBeenCalledExactlyOnceWith(projectId);
    expect(mocks.getRunningTimerAction).toHaveBeenCalledExactlyOnceWith();
    expect(operation("getItemDetailAction").readOnly).toBe(true);
    expect(operation("getRunningTimerAction").readOnly).toBe(false);
  });

  it("requires confirmation for refreshing the running timer because it can auto-pause work", async () => {
    const commands = createCommandService({
      identity: { userId, sessionHash: "session" }, authorize: mocks.adminActor, operations: adminOperations,
      repository: { current: vi.fn(), get: vi.fn(), save: vi.fn(), claim: vi.fn(), finish: vi.fn() },
      context: { hydrate: async (_operation, fields) => fields, inspect: async () => ({ fingerprint: "state", labels: {} }) },
    });
    await expect(commands.query("getRunningTimerAction", {})).rejects.toThrow(/requires a reviewed command/i);
    expect(mocks.getRunningTimerAction).not.toHaveBeenCalled();
  });
});


it("reports no available capacity when remaining work exceeds the window capacity", async () => {
  mocks.workloadNext2Weeks.mockResolvedValue([{ id: userId, name: "Teammate", remainingHours: 90, capacityHours: 80, pct: 113, over: true, laterHours: 2 }]);
  expect(await operation("workload").execute!({ userId })).toMatchObject({ ok: true, data: { people: { results: [{ remainingWorkHours: 90, capacityHours: 80, availableCapacityHours: 0, utilizationPercent: 113, laterWorkHours: 2, over: true }] } } });
});
