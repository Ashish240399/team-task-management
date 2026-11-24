// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
vi.mock("server-only", () => ({}));
import { projectSchema } from "@/lib/validation";
import { defineOperation } from "./operation-definition";
import { createCommandService, type StoredCommand, type CommandRepository } from "./commands";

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
  it("recovers from an unrecognized model field on the next correction", async () => {
    const commands = service();
    await commands.prepare(conversationId, "createProjectAction", { name: "Demo", unexpectedField: "incorrect" });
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
