// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@/lib/assistant/contracts";
import type { CommandPreview } from "@/lib/assistant/command-contracts";
import type { CommandRepository, CommandService, StoredCommand } from "@/server/assistant/commands";

vi.mock("server-only", () => ({}));
const h = vi.hoisted(() => ({ identity: vi.fn(), authorize: vi.fn(), acquire: vi.fn(), save: vi.fn(), latest: vi.fn(), release: vi.fn(), invoke: vi.fn(), createProject: vi.fn(), saveSprint: vi.fn(), commands: undefined as unknown as CommandService }));
vi.mock("@/server/auth", () => ({ UserError: class UserError extends Error {} }));
vi.mock("@/server/assistant/identity", () => ({ assistantIdentity: h.identity, verifyAssistantIdentity: h.authorize }));
vi.mock("@/server/assistant/store", () => ({ acquireConversation: h.acquire, saveReply: h.save, latestConversation: h.latest, releaseConversation: h.release, consumeRateLimit: vi.fn(), deleteConversation: vi.fn() }));
vi.mock("@/server/assistant/model", () => ({ createAssistantModel: () => ({ invoke: h.invoke }) }));
vi.mock("@/server/assistant/runtime", () => ({ commandsFor: async () => h.commands, resolveFor: () => vi.fn() }));
vi.mock("@/server/assistant/command-repository", () => ({ deleteConversationCommands: vi.fn() }));
vi.mock("@/server/queries", () => ({ projectCards: vi.fn(), usersAdmin: vi.fn(), projectDetail: vi.fn(), itemDetail: vi.fn() }));
vi.mock("@/server/work", () => ({ getSettings: async () => ({ timezone: "Asia/Kolkata" }) }));
vi.mock("@/app/actions/projects", () => ({ createProjectAction: h.createProject, updateProjectAction: vi.fn(), changeProjectDateAction: vi.fn(), deleteProjectAction: vi.fn() }));
vi.mock("@/app/actions/sprints", () => ({ sprintChoicesAction: vi.fn(), saveSprintAction: h.saveSprint, deleteSprintAction: vi.fn() }));
vi.mock("@/app/actions/items", () => ({ createItemAction: vi.fn(), updateItemAction: vi.fn(), proposeTaskAction: vi.fn(), proposeSubtaskAction: vi.fn(), approveProposalAction: vi.fn(), addCommentAction: vi.fn(), editCommentAction: vi.fn(), deleteCommentAction: vi.fn(), deleteItemAction: vi.fn() }));
vi.mock("@/app/actions/planning", () => ({ previewChangeRequestAction: vi.fn(), applyChangeRequestAction: vi.fn(), reorderQueueAction: vi.fn(), setBlockedByAction: vi.fn() }));

import { GET, PATCH, POST } from "./route";
import { createCommandService } from "@/server/assistant/commands";
import { projectOperations } from "@/server/assistant/operations-projects";
import { AssistantError } from "@/server/assistant/policy";

const conversationId = "111111111111111111111111", userId = "222222222222222222222222", projectId = "333333333333333333333333";
const identity = { userId, sessionHash: "owned-session" };
const name = "Demo Assistant test";
const details = { code: "DEMO", priority: "medium", startDate: "2026-11-25", deadline: "2026-12-10" };
const fullPayload = { name, ...details, description: "", status: "planning", memberIds: [] };
let messages: ChatMessage[];
let records: Map<string, StoredCommand>;
const request = (body: unknown, method = "POST") => new Request("https://team.invalid/api/admin-assistant", { method, headers: { origin: "https://team.invalid", "content-type": "application/json" }, body: JSON.stringify(body) });
const scriptedPrepare = (fields: Record<string, unknown>, callId: string) => ({ calls: [{ id: callId, name: "prepare_admin_action", args: { operation: "createProjectAction", fields } }] });

it("clears the cookie when the Assistant detects an ended session", async () => {
  h.identity.mockRejectedValue(new AssistantError("Session ended", 401));
  const response = await GET();
  expect(response.status).toBe(401);
  expect(response.headers.get("set-cookie")).toContain("tt_session=");
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("ADMIN_ASSISTANT_ENABLED", "true"); vi.stubEnv("OPENAI_API_KEY", "fixture-only"); vi.stubEnv("OPENAI_MODEL", "fixture-model");
  vi.stubEnv("LANGCHAIN_TRACING", ""); vi.stubEnv("LANGSMITH_TRACING", "false"); vi.stubEnv("LANGCHAIN_TRACING_V2", "false");
  messages = []; records = new Map();
  h.identity.mockResolvedValue(identity);
  h.release.mockResolvedValue(undefined);
  h.authorize.mockResolvedValue({ id: userId, name: "Admin", username: "admin", roles: ["admin"], isAdmin: true, isQa: false, capacityHoursPerDay: 8 });
  h.acquire.mockImplementation(async (_identity, requestedId) => {
    if (requestedId && requestedId !== conversationId) throw new AssistantError("Unavailable conversation", 404);
    return { id: conversationId, leaseId: "lease", messages: structuredClone(messages) };
  });
  h.save.mockImplementation(async (_identity, _id, _lease, text, reply) => { messages.push({ role: "user", text, handoffs: [] }, { role: "assistant", ...reply }); });
  h.latest.mockImplementation(async () => ({ id: conversationId, messages: structuredClone(messages) }));
  h.createProject.mockResolvedValue({ ok: true, data: { id: projectId } });
  h.saveSprint.mockResolvedValue({ ok: true, data: undefined });
  h.invoke.mockImplementation(async () => { throw new Error("The scripted provider must never be invoked for trusted confirmations"); });
  const owned = (command: StoredCommand, owner: typeof identity, conversation: string) => command.ownerId === owner.userId && command.sessionHash === owner.sessionHash && command.conversationId === conversation;
  const repository: CommandRepository = {
    current: async (owner, conversation) => structuredClone([...records.values()].filter(command => owned(command, owner, conversation)).at(-1) ?? null),
    get: async (owner, conversation, id) => { const command = records.get(id); return command && owned(command, owner, conversation) ? structuredClone(command) : null; },
    save: async (owner, command, previousRevision) => {
      const previous = records.get(command.id);
      if (previousRevision !== undefined && (!previous || !owned(previous, owner, command.conversationId) || previous.revision !== previousRevision || !["needs_input", "ready", "stale"].includes(previous.status))) throw new AssistantError("Preview changed", 409);
      records.set(command.id, structuredClone(command));
    },
    claim: async (owner, conversation, id, revision) => {
      const command = records.get(id);
      if (!command || !owned(command, owner, conversation) || command.revision !== revision || command.status !== "ready" || Date.parse(command.expiresAt) <= Date.now()) return null;
      command.status = "running"; return structuredClone(command);
    },
    finish: async (owner, command) => {
      const previous = records.get(command.id);
      if (!previous || !owned(previous, owner, command.conversationId) || previous.status !== "running") throw new AssistantError("Claim changed", 409);
      records.set(command.id, structuredClone(command));
    },
  };
  h.commands = createCommandService({ identity, authorize: h.authorize, operations: projectOperations, repository, context: { hydrate: async (_operation, fields) => fields, inspect: async () => ({ fingerprint: "fixed-project-context", labels: {} }) } });
});
afterEach(() => vi.unstubAllEnvs());

async function titleOnly() {
  h.invoke.mockResolvedValueOnce({ calls: [{ id: "describe-project", name: "describe_admin_action", args: { operation: "createProjectAction" } }] }).mockResolvedValueOnce(scriptedPrepare({ name }, "prepare-title"));
  const response = await POST(request({ message: `Create a project called ${name}` }));
  expect(response.status).toBe(200);
  const result = await response.json() as { id: string; command: CommandPreview; messages: ChatMessage[] };
  expect(result.command.status).toBe("needs_input");
  expect(result.command.fields).toEqual({ name });
  expect(result.command.missing.map(issue => issue.field).sort()).toEqual(["code", "deadline", "priority", "startDate"]);
  expect(result.messages.at(-1)?.text).toMatch(/start date|startDate/i);
  expect(result.messages.at(-1)?.text).toMatch(/end date|deadline/i);
  expect(h.createProject).not.toHaveBeenCalled();
  return result.command;
}
async function collectDetails() {
  h.invoke.mockResolvedValueOnce(scriptedPrepare(details, "prepare-details"));
  const response = await POST(request({ conversationId, message: "Code DEMO, medium priority, start 2026-11-25 and end 2026-12-10" }));
  expect(response.status).toBe(200);
  const result = await response.json() as { command: CommandPreview; messages: ChatMessage[] };
  expect(result.command.status).toBe("ready");
  expect(result.command.fields).toEqual(fullPayload);
  expect(result.command.missing).toEqual([]);
  expect(result.command.display).toEqual(expect.arrayContaining([{ label: "Name", value: name }, { label: "Project code", value: "DEMO" }, { label: "Start date", value: "2026-11-25" }, { label: "End date", value: "2026-12-10" }]));
  expect(h.createProject).not.toHaveBeenCalled();
  return result.command;
}
async function confirm(command: CommandPreview, transport: "typed" | "card") {
  const response = transport === "typed" ? await POST(request({ conversationId, message: "confirm" })) : await PATCH(request({ conversationId, commandId: command.id, revision: command.revision, decision: "confirm" }, "PATCH"));
  const result = await response.json();
  return { response, command: (transport === "typed" ? result.command : result.conversation?.command) as CommandPreview };
}

describe("project creation through conversation, real agent and command service", () => {
  it("repairs model field mistakes within the same turn instead of asking the Admin to fix the contract", async () => {
    h.invoke.mockResolvedValueOnce(scriptedPrepare({ ...fullPayload, projectDeadline: details.deadline }, "wrong-field"))
      .mockResolvedValueOnce(scriptedPrepare({ ...fullPayload, startDate: `${details.startDate}T00:00:00.000Z`, deadline: `${details.deadline}T00:00:00.000Z` }, "repaired"));
    const response = await POST(request({ message: "Create Demo Assistant test, code DEMO, medium priority, November 25 through December 10 2026" }));
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result.command.status).toBe("ready"); expect(result.command.fields).toEqual(fullPayload);
    const feedback = h.invoke.mock.calls[1][0].find((m: { role: string; text: string }) => m.role === "tool" && JSON.parse(m.text).status === "invalid_action_contract");
    expect(JSON.parse(feedback.text)).toMatchObject({ status: "invalid_action_contract", operation: "createProjectAction", issues: [{ field: "projectDeadline" }], contract: { schema: { properties: { deadline: { format: "date" } } } } });
    expect(result.messages.at(-1).text).not.toMatch(/unrecognized|projectDeadline/i);
    expect(h.createProject).not.toHaveBeenCalled();
    expect((await confirm(result.command, "typed")).command.status).toBe("succeeded");
    expect(h.createProject).toHaveBeenCalledExactlyOnceWith(fullPayload);
  });
  it("creates the reported sprint using canonical values only after confirmation", async () => {
    h.invoke.mockResolvedValueOnce({ calls: [{ id: "sprint", name: "prepare_admin_action", args: { operation: "saveSprintAction", fields: { projectId, name: "Sprint 1", startDate: "2026-11-26T00:00:00.000Z", reschedulingAllowed: false } } }] });
    const response = await POST(request({ message: "Create Sprint 1 in Demo project starting November 26, 2026" }));
    expect(response.status).toBe(200);
    const result = await response.json(); expect(result.command.status).toBe("ready");
    expect(h.saveSprint).not.toHaveBeenCalled();
    expect((await confirm(result.command, "card")).command.status).toBe("succeeded");
    expect(h.saveSprint).toHaveBeenCalledExactlyOnceWith(projectId, { name: "Sprint 1", startDate: "2026-11-26", rescheduleWork: false }, undefined);
  });
  it("bounds repeated model contract mistakes without writing or persisting a malformed command", async () => {
    h.invoke.mockResolvedValue(scriptedPrepare({ name, inventedField: true }, "wrong-field"));
    const response = await POST(request({ message: `Create project ${name}` }));
    expect(response.status).toBe(429); expect(h.invoke).toHaveBeenCalledTimes(8);
    expect(h.createProject).not.toHaveBeenCalled(); expect(records.size).toBe(0);
  });
  it("repairs an old nested draft in the same turn using explicit draft replacement", async () => {
    const fields = { itemId: projectId, estimateHours: 2, approve: true, range: { plannedStartDate: "2026-11-26", plannedFinishDate: "2026-11-27" } };
    const prior = await h.commands.prepare(conversationId, "approveProposalAction", fields);
    const old = records.get(prior.id)!;
    old.fields.range = { startDate: "2026-11-26T00:00:00.000Z" }; old.suppliedFields = structuredClone(old.fields); old.status = "needs_input";
    h.invoke.mockResolvedValueOnce({ calls: [{ id: "patch", name: "prepare_admin_action", args: { operation: "approveProposalAction", fields } }] })
      .mockResolvedValueOnce({ calls: [{ id: "replace", name: "prepare_admin_action", args: { operation: "approveProposalAction", fields, replaceDraft: true } }] });
    const response = await POST(request({ conversationId, message: "Use November 26 through 27 for that proposal" }));
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result.command.status).toBe("ready"); expect(result.command.id).toBe(prior.id); expect(result.command.fields).toEqual(fields);
    expect(h.invoke).toHaveBeenCalledTimes(2); expect(h.createProject).not.toHaveBeenCalled();
  });
  it.each(["typed", "card"] as const)("collects fields over three turns and executes once using %s confirmation", async transport => {
    const draft = await titleOnly();
    const ready = await collectDetails();
    expect(ready.id).toBe(draft.id);
    const providerCalls = h.invoke.mock.calls.length;
    const result = await confirm(ready, transport);
    expect(result.response.status).toBe(200);
    expect(result.command.status).toBe("succeeded");
    expect(result.command.result?.href).toBe(`/projects/${projectId}`);
    expect(h.createProject).toHaveBeenCalledExactlyOnceWith({ name: "Demo Assistant test", code: "DEMO", priority: "medium", startDate: "2026-11-25", deadline: "2026-12-10", description: "", status: "planning", memberIds: [] });
    expect(h.invoke).toHaveBeenCalledTimes(providerCalls);
    const restored = await GET();
    expect(await restored.json()).toMatchObject({ conversation: { id: conversationId, command: { id: ready.id, status: "succeeded" } } });
  });

  it("preserves the supplied project name when the Admin corrects one date", async () => {
    await titleOnly();
    const ready = await collectDetails();
    h.invoke.mockResolvedValueOnce(scriptedPrepare({ deadline: "2026-12-11" }, "correct-date"));
    const response = await POST(request({ conversationId, message: "Make the end date 2026-12-11 instead" }));
    expect(response.status).toBe(200);
    const corrected = (await response.json()).command as CommandPreview;
    expect(corrected.id).toBe(ready.id);
    expect(corrected.revision).toBe(ready.revision + 1);
    expect(corrected.fields).toEqual({ ...fullPayload, deadline: "2026-12-11" });
    expect(h.createProject).not.toHaveBeenCalled();
    expect((await confirm(corrected, "card")).response.status).toBe(200);
    expect(h.createProject).toHaveBeenCalledExactlyOnceWith({ name: "Demo Assistant test", code: "DEMO", priority: "medium", startDate: "2026-11-25", deadline: "2026-12-11", description: "", status: "planning", memberIds: [] });
  });

  it.each(["typed", "card"] as const)("replayed %s confirmation returns the saved outcome without provider or action retries", async transport => {
    await titleOnly();
    const ready = await collectDetails();
    expect((await confirm(ready, transport)).response.status).toBe(200);
    const providerCalls = h.invoke.mock.calls.length;
    const repeated = await confirm(ready, transport);
    expect(repeated.response.status).toBe(200);
    expect(repeated.command.status).toBe("succeeded");
    expect(h.createProject).toHaveBeenCalledTimes(1);
    expect(h.invoke).toHaveBeenCalledTimes(providerCalls);
  });

  it("never calls the original action when required project fields are still missing", async () => {
    const draft = await titleOnly();
    const result = await confirm(draft, "card");
    expect(result.response.status).toBe(409);
    expect(h.createProject).not.toHaveBeenCalled();
    expect(records.get(draft.id)?.status).toBe("needs_input");
  });
});
