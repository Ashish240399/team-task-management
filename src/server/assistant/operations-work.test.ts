// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const actions = vi.hoisted(() => Object.fromEntries([
  "startTimerAction", "setBranchAction", "pauseTimerAction", "completeAction", "startQaAction", "finishTestingAction",
  "raiseDependencyAction", "dependencyAction", "overrideStatusAction", "createIssueAction", "issueAction", "issueCommentAction",
  "addManualEntryAction", "requestCorrectionAction", "decideManualEntryAction", "decideCorrectionAction", "adminEditLogAction", "markReviewedAction",
  "convertDependencyAction", "fixCommitLinkAction",
].map(id => [id, vi.fn()])));
vi.mock("@/app/actions/work", () => actions);
vi.mock("@/app/actions/issues", () => actions);
vi.mock("@/app/actions/time", () => actions);
vi.mock("@/app/actions/admin", () => actions);

import { workOperations } from "./operations-work";

const itemId = "111111111111111111111111";
const otherId = "222222222222222222222222";
const url = "https://github.com/acme/app/commit/abcdef123456";
const time = { date: "2026-11-24", start: "09:00", end: "10:00", reason: "Forgot timer" };
const commits = [{ url, description: "Fix input" }];
const cases: [string, Record<string, unknown>, unknown[]][] = [
  ["startTimerAction", { itemId, confirmSwitch: false, branch: "fix/input" }, [itemId, false, "fix/input"]],
  ["setBranchAction", { itemId, branch: "fix/input" }, [itemId, "fix/input"]],
  ["pauseTimerAction", { itemId, reason: "Meeting" }, ["Meeting", itemId]],
  ["completeAction", { itemId, commits, fixDescription: "Fixed input", note: "Ready", qaReady: false, branch: "fix/input" }, [itemId, { commits, fixDescription: "Fixed input", note: "Ready", qaReady: false, branch: "fix/input" }]],
  ["completeAction", { itemId, commits: [], qaReady: false }, [itemId, { commits: [], qaReady: false }]],
  ["completeAction", { itemId, qaReady: false }, [itemId, { commits: [], qaReady: false }]],
  ["startQaAction", { itemId, confirmSwitch: false }, [itemId, false]],
  ["finishTestingAction", { itemId }, [itemId]],
  ["raiseDependencyAction", { itemId, providerId: otherId, description: "Need API", neededBy: "2026-11-25", keepWorking: false }, [itemId, { providerId: otherId, description: "Need API", neededBy: "2026-11-25", keepWorking: false }]],
  ["dependencyAction", { dependencyId: otherId, action: "reject", note: "Missing API" }, [otherId, "reject", "Missing API"]],
  ["overrideStatusAction", { itemId, status: "paused", reason: "Waiting" }, [itemId, "paused", "Waiting"]],
  ["createIssueAction", { itemId, title: "Broken input", severity: "critical" }, [itemId, { title: "Broken input", description: "", severity: "critical" }]],
  ["issueAction", { issueId: otherId, action: "fix", comment: "Fixed input" }, [otherId, "fix", "Fixed input"]],
  ["issueCommentAction", { issueId: otherId, comment: " Checked " }, [otherId, "Checked"]],
  ["addManualEntryAction", { itemId, ...time }, [{ itemId, ...time }]],
  ["requestCorrectionAction", { logId: otherId, ...time }, [otherId, time]],
  ["decideManualEntryAction", { logId: otherId, approve: false, note: "Duplicate" }, [otherId, false, "Duplicate"]],
  ["decideCorrectionAction", { correctionId: otherId, approve: false, note: "Wrong range" }, [otherId, false, "Wrong range"]],
  ["adminEditLogAction", { logId: otherId, ...time }, [otherId, time]],
  ["markReviewedAction", { logId: otherId }, [otherId]],
  ["convertDependencyAction", { dependencyId: otherId, title: "API work", estimateHours: 0.25, sprintId: itemId, plannedStartDate: "2026-11-24", plannedFinishDate: "2026-11-25" }, [otherId, { title: "API work", estimateHours: 0.25, sprintId: itemId, plannedStartDate: "2026-11-24", plannedFinishDate: "2026-11-25" }]],
  ["fixCommitLinkAction", { submissionId: otherId, commitIndex: 0, url }, [otherId, 0, url]],
];

beforeEach(() => {
  vi.resetAllMocks();
  Object.values(actions).forEach(action => action.mockResolvedValue({ ok: true, data: { id: otherId } }));
});

describe("work operation action boundary", () => {
  it("collects sprint and development dates before converting a dependency to a root task", () => {
    const operation = workOperations.find(operation => operation.id === "convertDependencyAction")!;
    const parsed = operation.schema.safeParse({ dependencyId: otherId, title: "API work", estimateHours: 1 });
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(parsed.error.issues.map(issue => issue.path[0]).sort()).toEqual(["plannedFinishDate", "plannedStartDate", "sprintId"]);
    expect(operation.schema.safeParse({ dependencyId: otherId, title: "API work", estimateHours: 1, sprintId: itemId, plannedStartDate: "2026-11-25", plannedFinishDate: "2026-11-24" }).success).toBe(false);
  });

  it.each(cases)("%s translates flat fields to the existing action contract", async (id, input, expected) => {
    const operation = workOperations.find(operation => operation.id === id);
    expect(operation, `Missing executable adapter: ${id}`).toBeDefined();
    expect(operation!.mode).toBe("action");
    expect(operation!.readOnly).not.toBe(true);
    expect(await operation!.execute!(input)).toEqual({ ok: true, data: { id: otherId } });
    expect(actions[id]).toHaveBeenCalledExactlyOnceWith(...expected);
  });

  it.each(cases)("%s rejects unrecognized input before any action runs", async (id, input) => {
    const operation = workOperations.find(operation => operation.id === id)!;
    expect(operation, `Missing executable adapter: ${id}`).toBeDefined();
    await expect(operation.execute!({ ...input, bypassChecks: true })).rejects.toThrow();
    expect(actions[id]).not.toHaveBeenCalled();
  });

  it.each([
    ["pauseTimerAction", { reason: "Meeting" }],
    ["pauseTimerAction", { itemId: "wrong" }],
    ["startTimerAction", { itemId: "wrong" }],
    ["setBranchAction", { itemId, branch: "bad branch" }],
    ["completeAction", { itemId, qaReady: false, commits: [{ url: "https://github.com/acme/app/tree/main", description: "Fix" }] }],
    ["completeAction", { itemId, commits }],
    ["raiseDependencyAction", { itemId, providerId: otherId, description: " " }],
    ["dependencyAction", { dependencyId: otherId, action: "delete" }],
    ["dependencyAction", { dependencyId: otherId, action: "deliver" }],
    ["overrideStatusAction", { itemId, status: "invalid", reason: "Fix" }],
    ["overrideStatusAction", { itemId, status: "paused", reason: " " }],
    ["createIssueAction", { itemId, title: " " }],
    ["issueAction", { issueId: otherId, action: "reopen" }],
    ["issueCommentAction", { issueId: otherId, comment: " " }],
    ["addManualEntryAction", { itemId, ...time, start: "25:00" }],
    ["requestCorrectionAction", { logId: otherId, ...time, reason: " " }],
    ["decideManualEntryAction", { logId: otherId, approve: false }],
    ["decideCorrectionAction", { correctionId: otherId, approve: false, note: " " }],
    ["convertDependencyAction", { dependencyId: otherId, title: "API", estimateHours: 0 }],
    ["convertDependencyAction", { dependencyId: otherId, title: "API", estimateHours: 0.3 }],
    ["fixCommitLinkAction", { submissionId: otherId, commitIndex: -1, url }],
    ["fixCommitLinkAction", { submissionId: otherId, commitIndex: 0, url: "broken" }],
  ])("%s rejects invalid fields before invoking the action", async (id, input) => {
    const operation = workOperations.find(operation => operation.id === id)!;
    expect(operation, `Missing executable adapter: ${id}`).toBeDefined();
    await expect(operation.execute!(input)).rejects.toThrow();
    expect(actions[id]).not.toHaveBeenCalled();
  });

  it("preserves action errors and timer self-check results", async () => {
    actions.startTimerAction.mockResolvedValueOnce({ ok: true, data: { needsConfirm: true, needsBranch: false } });
    const timer = workOperations.find(operation => operation.id === "startTimerAction")!;
    expect(timer).toBeDefined();
    expect(await timer.execute!({ itemId })).toEqual({ ok: true, data: { needsConfirm: true, needsBranch: false } });
    expect(actions.startTimerAction).toHaveBeenCalledWith(itemId, false, undefined);
    actions.finishTestingAction.mockResolvedValueOnce({ ok: false, error: "Retest fixed issues first" });
    expect(await workOperations.find(operation => operation.id === "finishTestingAction")!.execute!({ itemId })).toEqual({ ok: false, error: "Retest fixed issues first" });
  });
});
