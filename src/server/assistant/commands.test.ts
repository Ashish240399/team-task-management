// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
vi.mock("server-only", () => ({}));
import { projectSchema, sprintSchema, scheduleFields, requestFields, changeRequestSchema, manualEntrySchema, userSchema, userUpdateSchema } from "@/lib/validation";
import { defineOperation } from "./operation-definition";
import { createCommandService, type StoredCommand, type CommandRepository } from "./commands";
import { normalizeOperationInput, operationInputSchema } from "./operation-input";

const conversationId = "123456789012345678901234";
const identity = { userId: "admin", sessionHash: "session" };
let records: Map<string, StoredCommand>;
let fingerprint: string;
let writes: number;
let authorize: ReturnType<typeof vi.fn<() => Promise<unknown>>>;
let repo: CommandRepository;
function service() {
  return createCommandService({ identity, authorize, repository: repo,
    context: { hydrate: async (_op, fields) => fields, inspect: async () => ({ fingerprint, labels: {} }) },
    operations: [defineOperation({ id: "createProjectAction", title: "Create a project", schema: projectSchema.strict(), execute: async () => { writes++; return { ok: true, data: { id: conversationId } }; }, resultHref: () => `/projects/${conversationId}` }),
      defineOperation({ id: "createUserAction", title: "Add a teammate", schema: z.object({ name: z.string().min(1), password: z.string().min(8) }).strict(), mode: "secure", secretFields: ["password"], execute: async () => { writes++; return { ok: true, data: undefined }; } }),
      defineOperation({ id: "revealPasswordAction", title: "Reveal password", schema: z.object({ userId: z.string() }).strict(), mode: "secure", execute: async () => ({ ok: true, data: "private-password" }) }),
    ],
  });
}
beforeEach(() => {
  records = new Map(); fingerprint = "version-1"; writes = 0; authorize = vi.fn().mockResolvedValue({ id: "admin" });
  const owned = (c: StoredCommand, owner: typeof identity) => c.ownerId === owner.userId && c.sessionHash === owner.sessionHash;
  repo = {
    current: async (owner, conv) => [...records.values()].filter(c => owned(c, owner) && c.conversationId === conv).at(-1) ?? null,
    get: async (owner, conv, id) => { const c = records.get(id); return c && owned(c, owner) && c.conversationId === conv ? structuredClone(c) : null; },
    save: async (_owner, command) => { records.set(command.id, structuredClone(command)); },
    claim: async (owner, conv, id, revision) => { const c = records.get(id); if (!c || !owned(c, owner) || c.conversationId !== conv || c.revision !== revision || c.status !== "ready" || Date.parse(c.expiresAt) <= Date.now()) return null; c.status = "running"; return structuredClone(c); },
    finish: async (_owner, command) => { records.set(command.id, structuredClone(command)); },
  };
});
const complete = { name: "Demo Assistant test", code: "DEMO", startDate: "2026-11-25", deadline: "2026-12-10", priority: "medium" };

describe("conversational Admin commands", () => {
  it("collects missing custom sprint allocations and confirms the completed shared input", async () => {
    let saved: Record<string, unknown> | undefined;
    const commands = createCommandService({ identity, authorize, repository: repo,
      context: { hydrate: async (_op, fields) => fields, inspect: async () => ({ fingerprint, labels: {} }) },
      operations: [defineOperation({ id: "saveSprintAction", title: "Save sprint", schema: sprintSchema.strict(), execute: async input => { saved = input; return { ok: true, data: { id: conversationId } }; } })],
    });
    const draft = await commands.prepare(conversationId, "saveSprintAction", { name: "Short", startDate: "2026-11-30", durationDays: 5 });
    expect(draft.status).toBe("needs_input");
    expect(draft.missing).toEqual(expect.arrayContaining([expect.objectContaining({ field: "developmentDays" })]));
    expect(saved).toBeUndefined();
    const complete = await commands.prepare(conversationId, "saveSprintAction", { developmentDays: 4, qaDays: 1, deploymentDays: 0 });
    expect(complete.status).toBe("ready");
    await commands.confirm(conversationId, complete.id, complete.revision);
    expect(saved).toMatchObject({ name: "Short", startDate: "2026-11-30", durationDays: 5, developmentDays: 4, qaDays: 1, deploymentDays: 0 });
  });
  it("reuses the proposed estimate when a rejection draft is changed to approval", async () => {
    const commands = createCommandService({ identity, authorize, repository: repo,
      context: { hydrate: async (_op, fields) => ({ estimateHours: 4, ...fields }), inspect: async () => ({ fingerprint, labels: {} }) },
      operations: [defineOperation({ id: "approveProposalAction", title: "Review proposal", schema: z.object({ itemId: z.string(), approve: z.boolean(), estimateHours: z.number().default(0), note: z.string().optional() }).superRefine((v, ctx) => {
        if (!v.approve && !v.note) ctx.addIssue({ code: "custom", path: ["note"], message: "Give a rejection reason" });
        if (v.approve && v.estimateHours <= 0) ctx.addIssue({ code: "custom", path: ["estimateHours"], message: "Set an estimate" });
      }), execute: async () => ({ ok: true, data: undefined }) })],
    });
    await commands.prepare(conversationId, "approveProposalAction", { itemId: conversationId, approve: false });
    const approval = await commands.prepare(conversationId, "approveProposalAction", { approve: true });
    expect(approval.status).toBe("ready");
    expect(approval.fields.estimateHours).toBe(4);
  });

  it.each(["adminEditLogAction", "requestCorrectionAction"])("%s discards explicit corrections when selecting a different entry", async operation => {
    const commands = createCommandService({ identity, authorize, repository: repo,
      context: { hydrate: async (_op, fields) => ({ date: fields.logId === "A" ? "2026-11-25" : "2026-11-26", start: fields.logId === "A" ? "09:00" : "10:00", end: "11:00", ...fields }), inspect: async () => ({ fingerprint, labels: {} }) },
      operations: [defineOperation({ id: operation, title: "Edit time", schema: z.object({ logId: z.string(), date: z.string(), start: z.string(), end: z.string(), reason: z.string() }).strict(), execute: async () => ({ ok: true, data: undefined }) })],
    });
    await commands.prepare(conversationId, operation, { logId: "A", start: "08:00", reason: "Correction for A" });
    const other = await commands.prepare(conversationId, operation, { logId: "B" });
    expect(other.fields).toEqual({ logId: "B", date: "2026-11-26", start: "10:00", end: "11:00" });
    expect(other.missing.map(m => m.field)).toEqual(["reason"]);
  });

  it("shows resolved names in the review card instead of database field labels", async () => {
    const commands = createCommandService({ identity, authorize, repository: repo,
      context: { hydrate: async (_op, fields) => fields, inspect: async () => ({ fingerprint, labels: { [conversationId]: "Accounts" } }) },
      operations: [defineOperation({ id: "project", title: "Project", schema: z.object({ projectId: z.string() }), execute: async () => ({ ok: true, data: undefined }) })],
    });
    const draft = await commands.prepare(conversationId, "project", { projectId: conversationId });
    expect(draft.display).toEqual([{ label: "Project", value: "Accounts" }]);
  });

  it("asks for exactly the missing project fields instead of opening a form or writing", async () => {
    const draft = await service().prepare(conversationId, "createProjectAction", { name: "Demo Assistant test" });
    expect(draft.status).toBe("needs_input");
    expect(draft.missing.map(m => m.field)).toEqual(expect.arrayContaining(["code", "startDate", "deadline", "priority"]));
    expect(draft.missing.map(m => m.field)).not.toContain("name");
    expect(draft.fields.name).toBe("Demo Assistant test"); expect(writes).toBe(0);
  });
  it("preserves answers across turns and executes only the exact confirmed preview", async () => {
    const commands = service();
    const draft = await commands.prepare(conversationId, "createProjectAction", { name: complete.name });
    const ready = await commands.prepare(conversationId, "createProjectAction", { code: "DEMO", priority: "medium", startDate: complete.startDate, deadline: complete.deadline });
    expect(ready.id).toBe(draft.id); expect(ready.status).toBe("ready"); expect(writes).toBe(0);
    const result = await commands.confirm(conversationId, ready.id, ready.revision);
    expect(writes).toBe(1); expect(result.command.status).toBe("succeeded");
    expect(result.command.result?.href).toBe(`/projects/${conversationId}`);
  });
  it("never allows an incomplete, expired or older edited preview to execute", async () => {
    const commands = service();
    const draft = await commands.prepare(conversationId, "createProjectAction", { name: "Demo" });
    await expect(commands.confirm(conversationId, draft.id, draft.revision)).rejects.toThrow();
    const ready = await commands.prepare(conversationId, "createProjectAction", complete);
    await commands.prepare(conversationId, "createProjectAction", { name: "Changed title" });
    await expect(commands.confirm(conversationId, ready.id, ready.revision)).rejects.toThrow();
    const current = records.get(ready.id)!; current.expiresAt = "2000-01-01T00:00:00Z";
    await expect(commands.confirm(conversationId, current.id, current.revision)).rejects.toThrow(); expect(writes).toBe(0);
  });
  it("prevents duplicate writes under simultaneous or replayed confirmations", async () => {
    const commands = service(); const ready = await commands.prepare(conversationId, "createProjectAction", complete);
    await Promise.allSettled([commands.confirm(conversationId, ready.id, ready.revision), commands.confirm(conversationId, ready.id, ready.revision)]);
    await commands.confirm(conversationId, ready.id, ready.revision);
    expect(writes).toBe(1);
  });
  it("rejects a changed target state and a revoked session before executing", async () => {
    const commands = service(); const ready = await commands.prepare(conversationId, "createProjectAction", complete);
    fingerprint = "version-2";
    await expect(commands.confirm(conversationId, ready.id, ready.revision)).rejects.toThrow(/changed/i); expect(writes).toBe(0);
    authorize.mockRejectedValue(new Error("Session ended"));
    await expect(commands.prepare(conversationId, "createProjectAction", complete)).rejects.toThrow("Session ended");
  });
  it("does not confuse false, zero or an explicit empty array with a missing field", async () => {
    const commands = createCommandService({ identity, authorize, repository: repo, context: { hydrate: async (_op, f) => f, inspect: async () => ({ fingerprint, labels: {} }) }, operations: [defineOperation({ id: "decision", title: "Decide", schema: z.object({ approve: z.boolean(), buffer: z.number().min(0), members: z.array(z.string()) }).strict(), execute: async () => ({ ok: true, data: undefined }) })] });
    expect((await commands.prepare(conversationId, "decision", { approve: false, buffer: 0, members: [] })).status).toBe("ready");
  });
  it("cancels without executing and denies another Admin's command", async () => {
    const commands = service(); const ready = await commands.prepare(conversationId, "createProjectAction", complete);
    expect((await commands.cancel(conversationId, ready.id, ready.revision)).status).toBe("cancelled");
    await expect(commands.confirm(conversationId, ready.id, ready.revision)).rejects.toThrow();
    records.get(ready.id)!.ownerId = "other-admin";
    await expect(commands.confirm(conversationId, ready.id, ready.revision)).rejects.toThrow(/unavailable/i); expect(writes).toBe(0);
  });
  it("collects credentials through secure inputs and never persists them", async () => {
    const commands = service();
    await expect(commands.prepare(conversationId, "createUserAction", { name: "Dev", password: "secret123" })).rejects.toThrow(/secure/i);
    const ready = await commands.prepare(conversationId, "createUserAction", { name: "Dev" });
    expect(ready.status).toBe("ready"); expect(ready.secretFields).toEqual(["password"]);
    await expect(commands.confirm(conversationId, ready.id, ready.revision)).rejects.toThrow(/password/i);
    await commands.confirm(conversationId, ready.id, ready.revision, { password: "secret123" });
    expect(JSON.stringify([...records.values()])).not.toContain("secret123"); expect(writes).toBe(1);
  });
  it("returns sensitive outputs only in the ephemeral secure result", async () => {
    const commands = service(); const ready = await commands.prepare(conversationId, "revealPasswordAction", { userId: conversationId });
    const result = await commands.confirm(conversationId, ready.id, ready.revision);
    expect(result.sensitiveResult).toBe("private-password");
    expect(JSON.stringify(result.command)).not.toContain("private-password");
    expect(JSON.stringify([...records.values()])).not.toContain("private-password");
    expect((await commands.confirm(conversationId, ready.id, ready.revision)).sensitiveResult).toBeUndefined();
  });
  it("marks a lost execution outcome unknown and never retries the business action", async () => {
    const action = vi.fn(async () => { throw new Error("connection lost after commit"); });
    const commands = createCommandService({ identity, authorize, repository: repo, context: { hydrate: async (_op, f) => f, inspect: async () => ({ fingerprint, labels: {} }) }, operations: [defineOperation({ id: "write", title: "Write", schema: z.object({}), execute: action })] });
    const ready = await commands.prepare(conversationId, "write", {});
    expect((await commands.confirm(conversationId, ready.id, ready.revision)).command.status).toBe("unknown");
    await commands.confirm(conversationId, ready.id, ready.revision);
    expect(action).toHaveBeenCalledOnce();
  });
  it("collects state-dependent requirements and handles an action requesting more input", async () => {
    const commands = createCommandService({ identity, authorize, repository: repo, context: { hydrate: async (_op, f) => f, inspect: async () => ({ fingerprint, labels: {} }), requirements: async (_op, f) => f.branch ? [] : [{ field: "branch", message: "Which branch will you use?" }] }, operations: [defineOperation({ id: "start", title: "Start", schema: z.object({ branch: z.string().optional() }), execute: async () => ({ ok: true, data: { needsConfirm: true, runningItemTitle: "Another task" } }) })] });
    const draft = await commands.prepare(conversationId, "start", {});
    expect(draft.missing).toEqual([{ field: "branch", message: "Which branch will you use?" }]);
    const ready = await commands.prepare(conversationId, "start", { branch: "feature/demo" });
    const result = await commands.confirm(conversationId, ready.id, ready.revision);
    expect(result.command.status).toBe("needs_input");
    expect(result.command.missing[0].field).toBe("confirmSwitch");
  });
  it("does not claim a browser operation has executed when its control is merely ready", async () => {
    const commands = createCommandService({ identity, authorize, repository: repo, context: { hydrate: async (_op, f) => f, inspect: async () => ({ fingerprint, labels: {} }) }, operations: [defineOperation({ id: "exportData", title: "Export data", schema: z.object({}), mode: "browser", browser: "export" })] });
    const ready = await commands.prepare(conversationId, "exportData", {});
    expect((await commands.confirm(conversationId, ready.id, ready.revision)).command.status).toBe("awaiting_browser");
  });
  it("invalidates an older action when the Admin switches to another operation", async () => {
    const commands = service();
    const old = await commands.prepare(conversationId, "createProjectAction", complete);
    await commands.prepare(conversationId, "createUserAction", { name: "Dev" });
    await expect(commands.confirm(conversationId, old.id, old.revision)).rejects.toThrow();
    expect(writes).toBe(0);
  });
  it("rejects nested or unknown credential fields before persisting a draft", async () => {
    await expect(service().prepare(conversationId, "createProjectAction", { name: "Demo", metadata: { apiKey: "private-secret-value" } })).rejects.toThrow(/secure/i);
    expect(records.size).toBe(0);
  });
  it("lets the Admin correct a business validation error while keeping previous answers", async () => {
    let calls = 0;
    const commands = createCommandService({ identity, authorize, repository: repo, context: { hydrate: async (_op, f) => f, inspect: async () => ({ fingerprint, labels: {} }) }, operations: [defineOperation({ id: "create", title: "Create project", schema: projectSchema, execute: async () => ++calls === 1 ? { ok: false, error: "The code DEMO is already used." } : { ok: true, data: undefined } })] });
    const ready = await commands.prepare(conversationId, "create", complete);
    expect((await commands.confirm(conversationId, ready.id, ready.revision)).command.status).toBe("failed");
    const corrected = await commands.prepare(conversationId, "create", { code: "DEMO2" });
    expect(corrected.id).not.toBe(ready.id); expect(corrected.fields.name).toBe(complete.name);
    expect((await commands.confirm(conversationId, corrected.id, corrected.revision)).command.status).toBe("succeeded");
  });
  it("hydrates a new target without copying another record's values onto it", async () => {
    const commands = createCommandService({ identity, authorize, repository: repo, context: { hydrate: async (_op, f) => ({ title: f.itemId === "A" ? "Task A" : "Task B", estimateHours: f.itemId === "A" ? 4 : 8, ...f }), inspect: async () => ({ fingerprint, labels: {} }) }, operations: [defineOperation({ id: "updateItemAction", title: "Edit task", schema: z.object({ itemId: z.string(), title: z.string(), estimateHours: z.number() }).strict(), execute: async () => ({ ok: true, data: undefined }) })] });
    await commands.prepare(conversationId, "updateItemAction", { itemId: "A" });
    const second = await commands.prepare(conversationId, "updateItemAction", { itemId: "B" });
    expect(second.fields).toEqual({ itemId: "B", title: "Task B", estimateHours: 8 });
  });
  it("invalidates a ready approval when a correction violates the operation contract", async () => {
    const commands = service();
    const prior = await commands.prepare(conversationId, "createProjectAction", complete);
    await expect(commands.prepare(conversationId, "createProjectAction", { unexpectedField: "incorrect" })).rejects.toThrow(/contract/i);
    const invalidated = await commands.current(conversationId);
    expect(invalidated).toMatchObject({ id: prior.id, status: "stale", revision: prior.revision + 1, fields: prior.fields });
    await expect(commands.confirm(conversationId, prior.id, prior.revision)).rejects.toThrow();
    expect(writes).toBe(0);
    expect((await commands.prepare(conversationId, "createProjectAction", complete)).status).toBe("ready");
  });
  it("orders a replacement command after the previous one even within the same millisecond", async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-24T18:00:00Z"));
    try {
      const commands = service();
      const old = await commands.prepare(conversationId, "createProjectAction", complete);
      const next = await commands.prepare(conversationId, "createUserAction", { name: "Dev" });
      expect(Date.parse(records.get(next.id)!.createdAt)).toBeGreaterThan(Date.parse(records.get(old.id)!.createdAt));
    } finally { vi.useRealTimers(); }
  });
  it("runs the final snapshot check and original action inside the same guarded transaction", async () => {
    let inTransaction = false;
    const states: boolean[] = [];
    const commands = createCommandService({ identity, authorize, repository: repo,
      transaction: async work => { inTransaction = true; try { return await work(); } finally { inTransaction = false; } },
      context: { hydrate: async (_op, f) => f, inspect: async () => { states.push(inTransaction); return { fingerprint, labels: {} }; } },
      operations: [defineOperation({ id: "write", title: "Write", schema: z.object({}), execute: async () => { expect(inTransaction).toBe(true); writes++; return { ok: true, data: undefined }; } })],
    });
    const ready = await commands.prepare(conversationId, "write", {});
    expect((await commands.confirm(conversationId, ready.id, ready.revision)).command.status).toBe("succeeded");
    expect(states).toEqual([false, true]); expect(writes).toBe(1);
  });
  it("invalidates state changed at transaction start before invoking the original action", async () => {
    const commands = createCommandService({ identity, authorize, repository: repo,
      transaction: async work => { fingerprint = "concurrent-change"; return work(); },
      context: { hydrate: async (_op, f) => f, inspect: async () => ({ fingerprint, labels: {} }) },
      operations: [defineOperation({ id: "write", title: "Write", schema: z.object({}), execute: async () => { writes++; return { ok: true, data: undefined }; } })],
    });
    const ready = await commands.prepare(conversationId, "write", {});
    await expect(commands.confirm(conversationId, ready.id, ready.revision)).rejects.toThrow(/changed/i); expect(writes).toBe(0);
  });
  it("refreshes hydrated values after a stale preview while preserving only explicit edits", async () => {
    let actualName = "Original name";
    const commands = createCommandService({ identity, authorize, repository: repo, context: { hydrate: async (_op, f) => ({ name: actualName, priority: "low", ...f }), inspect: async () => ({ fingerprint, labels: {} }) }, operations: [defineOperation({ id: "updateProjectAction", title: "Edit project", schema: z.object({ projectId: z.string(), name: z.string(), priority: z.string() }).strict(), execute: async () => ({ ok: true, data: undefined }) })] });
    const ready = await commands.prepare(conversationId, "updateProjectAction", { projectId: "project", priority: "high" });
    actualName = "Teammate's newer name"; fingerprint = "v2";
    await expect(commands.confirm(conversationId, ready.id, ready.revision)).rejects.toThrow(/changed/i);
    const refreshed = await commands.prepare(conversationId, "updateProjectAction", {});
    expect(refreshed.fields).toEqual({ projectId: "project", priority: "high", name: "Teammate's newer name" });
  });
  it("derives estimate and dates from a newly selected proposal instead of the prior proposal", async () => {
    const commands = createCommandService({ identity, authorize, repository: repo, context: { hydrate: async (_op, f) => ({ estimateHours: f.itemId === "A" ? 4 : 8, range: { plannedStartDate: f.itemId === "A" ? "2026-11-25" : "2026-11-26" }, ...f }), inspect: async () => ({ fingerprint, labels: {} }) }, operations: [defineOperation({ id: "approveProposalAction", title: "Approve", schema: z.object({ itemId: z.string(), approve: z.boolean(), estimateHours: z.number(), range: z.object({ plannedStartDate: z.string() }) }).strict(), execute: async () => ({ ok: true, data: undefined }) })] });
    await commands.prepare(conversationId, "approveProposalAction", { itemId: "A", approve: true });
    const second = await commands.prepare(conversationId, "approveProposalAction", { itemId: "B", approve: true });
    expect(second.fields.estimateHours).toBe(8); expect(second.fields.range).toEqual({ plannedStartDate: "2026-11-26" });
  });
  it("asks plain specific questions for missing values", async () => {
    const draft = await service().prepare(conversationId, "createProjectAction", { name: "Demo" });
    expect(draft.missing.find(m => m.field === "startDate")?.message).toBe("What is the start date (YYYY-MM-DD)?");
    expect(draft.missing.find(m => m.field === "deadline")?.message).toBe("What is the end date (YYYY-MM-DD)?");
  });
});

describe("assistant operation input compatibility", () => {
  function commandsFor(id: string, schema: z.ZodObject, readOnly = false) {
    const execute = vi.fn<(input: Record<string, unknown>) => Promise<{ ok: true; data: undefined }>>(async () => ({ ok: true, data: undefined }));
    const hydrate = vi.fn(async (_op: string, fields: Record<string, unknown>) => fields);
    const commands = createCommandService({ identity, authorize, repository: repo,
      context: { hydrate, inspect: async () => ({ fingerprint, labels: {} }) },
      operations: [defineOperation({ id, title: id, schema, execute, readOnly })],
    });
    return { commands, execute, hydrate };
  }
  it.each([false, true])("repairs the reported sprint payload while retaining reschedulingAllowed=%s", async allowed => {
    const { commands, execute, hydrate } = commandsFor("saveSprintAction", sprintSchema.extend({ projectId: z.string() }).strict());
    const ready = await commands.prepare(conversationId, "saveSprintAction", { projectId: conversationId, name: "Sprint 1", startDate: "2026-11-26T00:00:00.000Z", reschedulingAllowed: allowed });
    expect(ready.status).toBe("ready"); expect(ready.missing).toEqual([]);
    expect(ready.fields).toEqual({ projectId: conversationId, name: "Sprint 1", startDate: "2026-11-26", rescheduleWork: allowed });
    expect(hydrate).toHaveBeenCalledWith("saveSprintAction", ready.fields);
    expect(execute).not.toHaveBeenCalled();
    await commands.confirm(conversationId, ready.id, ready.revision);
    expect(execute).toHaveBeenCalledExactlyOnceWith(ready.fields);
  });
  it("normalizes project calendar dates, preserves requestedAt and accepts the endDate alias", async () => {
    const requestedAt = "2026-01-01T09:30:00.000Z";
    const ready = await service().prepare(conversationId, "createProjectAction", { ...complete, title: complete.name, startDate: "2026-11-25T00:00:00.000Z", deadline: undefined, endDate: "2026-12-10T00:00:00Z", requestedAt });
    expect(ready.status).toBe("ready"); expect(ready.fields).toMatchObject({ startDate: complete.startDate, deadline: complete.deadline, requestedAt });
    expect(ready.fields).not.toHaveProperty("title"); expect(ready.fields).not.toHaveProperty("endDate");
  });
  it("recovers dates already stored in an older incomplete draft on the next answer", async () => {
    const commands = service();
    const draft = await commands.prepare(conversationId, "createProjectAction", { name: complete.name });
    const stored = records.get(draft.id)!;
    stored.suppliedFields = { name: complete.name, startDate: "2026-11-25T00:00:00.000Z", deadline: "2026-12-10T00:00:00.000Z" };
    const ready = await commands.prepare(conversationId, "createProjectAction", { code: complete.code, priority: complete.priority });
    expect(ready.status).toBe("ready"); expect(ready.fields).toMatchObject(complete);
    expect(records.get(ready.id)?.suppliedFields?.startDate).toBe(complete.startDate);
  });
  it("normalizes nested optional dates and discriminated change arrays without altering instants or explicit values", async () => {
    const schema = z.object({ range: scheduleFields, request: requestFields, changes: changeRequestSchema.shape.changes, enabled: z.boolean(), count: z.number(), members: z.array(z.string()) }).strict();
    const { commands } = commandsFor("nested", schema);
    const date = "2026-11-25T00:00:00.000Z", requestedAt = "2026-01-01T12:00:00Z";
    const ready = await commands.prepare(conversationId, "nested", { range: { plannedStartDate: date, plannedFinishDate: null }, request: { origin: "original", requestedBy: "Admin", requestedAt }, changes: [{ kind: "add", tempId: "one", title: "Task", assigneeId: conversationId, estimateHours: 1, priority: "medium", plannedStartDate: date }, { kind: "remove", itemId: conversationId }], enabled: false, count: 0, members: [] });
    expect(ready.status).toBe("ready");
    expect(ready.fields).toMatchObject({ range: { plannedStartDate: "2026-11-25", plannedFinishDate: null }, request: { requestedAt }, changes: [{ plannedStartDate: "2026-11-25" }, { kind: "remove" }], enabled: false, count: 0, members: [] });
  });
  it("normalizes query calendar dates and leaves time-of-day inputs unchanged", async () => {
    const { commands, execute } = commandsFor("report", manualEntrySchema.strict(), true);
    const input = { itemId: conversationId, date: "2026-11-25T00:00:00.000Z", start: "09:30", end: "10:30", reason: "Correction" };
    expect(await commands.query("report", input)).toMatchObject({ status: "read_result" });
    expect(execute).toHaveBeenCalledWith({ ...input, date: "2026-11-25" });
  });
  it.each(["2026-02-30T00:00:00.000Z", "2026-11-25T23:30:00Z", "2026-11-25T00:00:00+05:30", "25/11/2026"])("asks for a valid calendar date rather than guessing from %s", async startDate => {
    const { commands, execute } = commandsFor("saveSprintAction", sprintSchema.strict());
    const draft = await commands.prepare(conversationId, "saveSprintAction", { name: "Sprint", startDate });
    expect(draft.status).toBe("needs_input"); expect(draft.missing.map(m => m.field)).toContain("startDate"); expect(execute).not.toHaveBeenCalled();
  });
  it("does not guess which conflicting rescheduling flag was intended", async () => {
    const { commands, execute } = commandsFor("saveSprintAction", sprintSchema.strict());
    await expect(commands.prepare(conversationId, "saveSprintAction", { name: "Sprint", startDate: "2026-11-25", rescheduleWork: false, reschedulingAllowed: true })).rejects.toThrow(/contract/i);
    expect(execute).not.toHaveBeenCalled(); expect(records.size).toBe(0);
  });
  it("explicitly replaces a legacy malformed nested draft while invalidating its earlier preview", async () => {
    const { commands, execute } = commandsFor("nested", z.object({ name: z.string(), range: scheduleFields.strict() }).strict());
    const draft = await commands.prepare(conversationId, "nested", { name: "Proposal", range: { plannedStartDate: "2026-11-25" } });
    records.get(draft.id)!.suppliedFields = { name: "Proposal", range: { startDate: "2026-11-25T00:00:00.000Z" } };
    const corrected = { name: "Proposal", range: { plannedStartDate: "2026-11-25", plannedFinishDate: "2026-11-26" } };
    await expect(commands.prepare(conversationId, "nested", corrected)).rejects.toMatchObject({ replaceDraftRequired: true });
    const before = structuredClone(records.get(draft.id));
    await expect(commands.prepare(conversationId, "nested", { name: "Proposal", range: { anotherWrongDate: "2026-11-25" } }, true)).rejects.toThrow(/contract/i);
    expect(records.get(draft.id)).toEqual(before);
    const ready = await commands.prepare(conversationId, "nested", corrected, true);
    expect(ready.id).toBe(draft.id); expect(ready.revision).toBe(draft.revision + 2); expect(ready.status).toBe("ready");
    expect(ready.fields).toEqual(corrected); expect(execute).not.toHaveBeenCalled();
    await expect(commands.confirm(conversationId, draft.id, draft.revision)).rejects.toThrow();
    await commands.confirm(conversationId, ready.id, ready.revision); expect(execute).toHaveBeenCalledWith(corrected);
  });
});


describe("review approval safety", () => {
  it("disables a ready preview when the assistant rejects a correction before preparation", async () => {
    const commands = service();
    const ready = await commands.prepare(conversationId, "createProjectAction", complete);
    const stale = await commands.invalidate(conversationId, "The requested correction needs clarification.");
    expect(stale).toMatchObject({ id: ready.id, status: "stale", revision: ready.revision + 1, fields: ready.fields });
    await expect(commands.confirm(conversationId, ready.id, ready.revision)).rejects.toThrow();
    await expect(commands.confirm(conversationId, ready.id, stale!.revision)).rejects.toThrow();
    expect(writes).toBe(0);
    const corrected = await commands.prepare(conversationId, "createProjectAction", { name: "Corrected" });
    expect(corrected).toMatchObject({ status: "ready", fields: { ...complete, name: "Corrected" } });
  });

  it("does not alter completed commands or fabricate a draft when invalidating", async () => {
    const commands = service();
    expect(await commands.invalidate(conversationId, "Clarify")).toBeNull();
    const ready = await commands.prepare(conversationId, "createProjectAction", complete);
    const result = await commands.confirm(conversationId, ready.id, ready.revision);
    expect(await commands.invalidate(conversationId, "Clarify")).toEqual(result.command);
    expect(writes).toBe(1);
  });

  it("keeps an explicitly invalid estimate visible and unconfirmable instead of clamping it", async () => {
    const commands = createCommandService({ identity, authorize, repository: repo,
      context: { hydrate: async (_operation, fields) => fields, inspect: async () => ({ fingerprint, labels: {} }) },
      operations: [defineOperation({ id: "createItemAction", title: "Create task", schema: z.object({ estimateHours: z.number().min(0.25).max(500) }).strict(), execute: async () => { writes++; return { ok: true, data: undefined }; } })],
    });
    const ready = await commands.prepare(conversationId, "createItemAction", { estimateHours: 4 });
    const correction = await commands.prepare(conversationId, "createItemAction", { estimateHours: 5000 });
    expect(correction).toMatchObject({ status: "needs_input", fields: { estimateHours: 5000 } });
    expect(correction.missing).toEqual([expect.objectContaining({ field: "estimateHours" })]);
    await expect(commands.confirm(conversationId, ready.id, ready.revision)).rejects.toThrow();
    await expect(commands.confirm(conversationId, correction.id, correction.revision)).rejects.toThrow();
    expect(writes).toBe(0);
  });

  it("uses readable display labels independently of missing-input questions", async () => {
    const commands = createCommandService({ identity, authorize, repository: repo,
      context: { hydrate: async (_operation, fields) => fields, inspect: async () => ({ fingerprint, labels: { [conversationId]: "Accounts" } }) },
      operations: [defineOperation({ id: "display", title: "Display", schema: z.object({ name: z.string(), username: z.string(), roles: z.array(z.string()), capacityHoursPerDay: z.number(), priority: z.string(), projectId: z.string() }).strict() })],
    });
    const draft = await commands.prepare(conversationId, "display", { name: "Ana", username: "ana", roles: ["member"], capacityHoursPerDay: 8, priority: "high", projectId: conversationId });
    expect(draft.display).toEqual([{ label: "Name", value: "Ana" }, { label: "Username", value: "ana" }, { label: "Roles", value: "member" }, { label: "Capacity hours per day", value: "8" }, { label: "Priority", value: "high" }, { label: "Project", value: "Accounts" }]);
  });
});


describe("project membership input intent", () => {
  const operation = defineOperation({ id: "updateProjectAction", title: "Edit project", schema: z.object({ projectId: z.string(), memberIds: z.array(z.string()).optional(), addMemberIds: z.array(z.string()).optional(), removeMemberIds: z.array(z.string()).optional() }).strict() });

  it.each([
    { memberIds: ["kept"], addMemberIds: ["new"] },
    { memberIds: [], removeMemberIds: ["removed"] },
    { addMemberIds: ["same"], removeMemberIds: ["same"] },
  ])("rejects conflicting membership instructions before hydration: %j", fields => {
    expect(() => normalizeOperationInput(operation, { projectId: "project", ...fields })).toThrow(/contract/i);
  });

  it("preserves additive and removal selectors without reinterpreting them as a replacement", () => {
    const fields = { projectId: "project", addMemberIds: ["new"], removeMemberIds: ["removed"] };
    expect(normalizeOperationInput(operation, fields)).toEqual(fields);
    const schema = operationInputSchema(operation);
    expect(schema.properties?.addMemberIds).toMatchObject({ description: expect.stringContaining("resolve_admin_reference kind=users") });
    expect(schema.properties?.removeMemberIds).toMatchObject({ description: expect.stringContaining("resolve_admin_reference kind=users") });
  });
});


describe("reviewing explicitly cleared fields", () => {
  it("shows a cleared edit rather than hiding it with empty optional defaults", async () => {
    const commands = createCommandService({ identity, authorize, repository: repo,
      context: { hydrate: async (_operation, fields) => ({ description: "Old description", ...fields }), inspect: async () => ({ fingerprint, labels: {} }) },
      operations: [defineOperation({ id: "updateProjectAction", title: "Edit project", schema: z.object({ projectId: z.string(), description: z.string().default("") }).strict() })],
    });
    const draft = await commands.prepare(conversationId, "updateProjectAction", { projectId: "project", description: "" });
    expect(draft.fields.description).toBe("");
    expect(draft.display).toContainEqual({ label: "Description", value: "Cleared" });
  });
});


describe("single role input compatibility", () => {
  function userCommands(operationId: "createUserAction" | "updateUserAction") {
    const create = operationId === "createUserAction";
    const execute = vi.fn<(input: Record<string, unknown>) => Promise<{ ok: true; data: undefined }>>(async () => { writes++; return { ok: true, data: undefined }; });
    const operation = defineOperation({ id: operationId, title: "Save teammate",
      schema: create ? userSchema.strict() : userUpdateSchema.extend({ userId: z.string() }).strict(),
      ...(create ? { mode: "secure" as const, secretFields: ["password"] } : {}),
      execute,
    });
    const commands = createCommandService({ identity, authorize, repository: repo,
      context: { hydrate: async (_operation, fields) => fields, inspect: async () => ({ fingerprint, labels: {} }) },
      operations: [operation],
    });
    return { commands, operation, execute, fields: create ? { name: "Ana", username: "ana" } : { userId: conversationId, name: "Ana" } };
  }

  describe.each(["createUserAction", "updateUserAction"] as const)("%s developer role", operationId => {
    it.each([
      { roles: "developer", expected: ["member"] },
      { roles: ["developer"], expected: ["member"] },
      { roles: ["developer", "qa"], expected: ["member", "qa"] },
    ])("prepares and confirms $roles using the stored role", async ({ roles, expected }) => {
      const { commands, fields, execute } = userCommands(operationId);
      const draft = await commands.prepare(conversationId, operationId, { ...fields, roles });
      expect(draft).toMatchObject({ status: "ready", missing: [], fields: { ...fields, roles: expected } });
      expect(draft.secretFields).toEqual(operationId === "createUserAction" ? ["password"] : []);
      expect(writes).toBe(0);
      const result = await commands.confirm(conversationId, draft.id, draft.revision, operationId === "createUserAction" ? { password: "secure-password" } : {});
      expect(result.command.status).toBe("succeeded");
      expect(execute).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ ...fields, roles: expected }));
    });

    it.each([
      { roles: ["admin"] }, { roles: ["developer", "admin"] }, { roles: ["manager"] }, { roles: [] },
    ])("asks for a valid role without exposing enum errors: $roles", async ({ roles }) => {
      const { commands, fields } = userCommands(operationId);
      const draft = await commands.prepare(conversationId, operationId, { ...fields, roles });
      expect(draft.status).toBe("needs_input");
      expect(draft.missing).toEqual([{ field: "roles", message: "Choose Developer, QA tester, or both." }]);
      await expect(commands.confirm(conversationId, draft.id, draft.revision)).rejects.toThrow(/incomplete/i);
      expect(writes).toBe(0);
    });
  });

  it.each(["createUserAction", "updateUserAction"] as const)("%s accepts a recognized single role without asking about arrays", async operationId => {
    const { commands, fields } = userCommands(operationId);
    const draft = await commands.prepare(conversationId, operationId, { ...fields, roles: "member" });
    expect(draft.status).toBe("ready");
    expect(draft.missing).toEqual([]);
    expect(draft.fields.roles).toEqual(["member"]);
    const qa = await commands.prepare(conversationId, operationId, { roles: "qa" });
    expect(qa.status).toBe("ready");
    expect(qa.fields.roles).toEqual(["qa"]);
    expect(writes).toBe(0);
  });

  it.each(["admin", "member, qa", "member and qa", "Member", ""])("does not infer a recognized role from %j", async roles => {
    const { commands, fields, operation } = userCommands("createUserAction");
    expect(normalizeOperationInput(operation, { roles })).toEqual({ roles });
    const draft = await commands.prepare(conversationId, "createUserAction", { ...fields, roles });
    expect(draft).toMatchObject({ status: "needs_input", fields: { roles } });
    expect(draft.missing).toEqual(expect.arrayContaining([expect.objectContaining({ field: "roles" })]));
    expect(writes).toBe(0);
  });

  it("preserves explicit role arrays and leaves other schema fields untouched", () => {
    const { operation } = userCommands("createUserAction");
    expect(normalizeOperationInput(operation, { roles: ["member", "qa"] })).toEqual({ roles: ["member", "qa"] });
    const textRole = defineOperation({ id: "textRole", title: "Text role", schema: z.object({ roles: z.string(), members: z.array(z.enum(["member", "qa"])) }).strict() });
    expect(normalizeOperationInput(textRole, { roles: "member", members: "qa" })).toEqual({ roles: "member", members: "qa" });
  });
});

it.each(["confirm", "repeat", "switch"])("recovers a legacy minimized command when asked to %s", async (action) => {
  const commands = createCommandService({ identity, authorize, repository: repo,
    context: { hydrate: async (_op, fields) => fields, inspect: async (_op, fields) => { expect(fields).toEqual({}); return { fingerprint, labels: {} }; } },
    operations: [defineOperation({ id: "generatePasswordAction", title: "Generate password", schema: z.object({}).strict(), mode: "secure", execute: async () => ({ ok: true, data: "test-only-generated-result" }) }), defineOperation({ id: "exportData", title: "Export data", schema: z.object({}).strict(), mode: "browser", browser: "export" })],
  });
  const ready = await commands.prepare(conversationId, "generatePasswordAction", {});
  const stored = records.get(ready.id)!;
  delete (stored as Partial<StoredCommand>).fields;
  delete stored.suppliedFields;
  expect(await commands.current(conversationId)).toMatchObject({ status: "ready", fields: {} });
  if (action === "confirm") {
    const result = await commands.confirm(conversationId, ready.id, ready.revision);
    expect(result.command.status).toBe("succeeded");
    expect(result.sensitiveResult).toBe("test-only-generated-result");
  } else {
    const operation = action === "repeat" ? "generatePasswordAction" : "exportData";
    expect(await commands.prepare(conversationId, operation, {})).toMatchObject({ operation, status: "ready", fields: {} });
  }
});

it("discards normalized import drafts when cancelling an uploaded XLSX command in chat", async () => {
  let retainedRows = ["private task description"];
  const commands = createCommandService({ identity, authorize, repository: repo, context: { hydrate: async (_op, fields) => fields, inspect: async () => ({ fingerprint, labels: {} }) }, operations: [defineOperation({ id: "importTasksFromXlsx", title: "Import tasks from XLSX", schema: z.object({ projectId: z.string() }), mode: "browser", browser: "xlsx" })], cancelBrowser: async () => { retainedRows = []; } });
  const preview = await commands.prepare(conversationId, "importTasksFromXlsx", { projectId: conversationId });
  const waiting = (await commands.confirm(conversationId, preview.id, preview.revision)).command;
  const cancelled = await commands.cancel(conversationId, waiting.id, waiting.revision);
  expect(cancelled.status).toBe("cancelled"); expect(retainedRows).toEqual([]);
});
