// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { runAssistant, type ModelReply, type AgentDependencies } from "./agent";
import { OperationInputError } from "./operation-input";

const id = "123456789012345678901234";
function fixture(replies: ModelReply[]) {
  const inputs: unknown[] = [];
  const deps = {
    authorize: vi.fn().mockResolvedValue({ id, isAdmin: true }),
    reads: {
      projects: vi.fn().mockResolvedValue([{ id, name: "Accounts", code: "ACC", status: "active", description: "password: hidden", passwordEnc: "never send this", memberIds: [] }]),
      users: vi.fn().mockResolvedValue(Array.from({ length: 25 }, (_, i) => ({ id, name: `Person ${i}`, username: `person${i}`, roles: ["member"], isActive: true, capacityHoursPerDay: 8, remainingHours: 4, email: "private@example.com", passwordHash: "secret" }))),
      project: vi.fn().mockResolvedValue({ project: { id, name: "Accounts", code: "ACC", status: "active" }, items: [], sprints: [], members: [] }),
      item: vi.fn().mockResolvedValue({ item: { id } }),
    },
    model: { invoke: vi.fn(async (messages: unknown) => { inputs.push(structuredClone(messages)); return replies.shift() ?? { text: "Done" }; }) },
    timezone: "Asia/Kolkata", today: "2026-11-24",
  } as unknown as AgentDependencies;
  return { deps, inputs };
}
describe("bounded assistant", () => {
  it("uses existing reads and projects only bounded, task-relevant fields", async () => {
    const { deps, inputs } = fixture([{ calls: [{ id: "t1", name: "search_team", args: { query: "" } }] }, { text: "Here is your team." }]);
    const result = await runAssistant([{ role: "user", text: "Show my team", handoffs: [] }], deps, AbortSignal.timeout(1000));
    expect(result).toEqual({ text: "Here is your team.", handoffs: [] });
    const context = JSON.stringify(inputs[1]);
    expect(context).toContain('hasMore');
    expect(context).toContain("Person 19");
    expect(context).not.toContain("Person 20");
    expect(context).not.toContain("private@example.com");
    expect(context).not.toContain("passwordHash");
  });
  it("returns navigation only from the allowlisted tool and validates target existence", async () => {
    const { deps } = fixture([{ calls: [{ id: "t1", name: "open_admin_operation", args: { operation: "saveSprintAction", targetId: id } }] }, { text: "Review this in the sprint controls." }]);
    const result = await runAssistant([{ role: "user", text: "Create a sprint", handoffs: [] }], deps, AbortSignal.timeout(1000));
    expect(result.handoffs).toEqual([expect.objectContaining({ operation: "saveSprintAction", href: `/projects/${id}` })]);
    expect(deps.reads.project).toHaveBeenCalledWith(expect.objectContaining({ id }), id);
  });
  it("refuses unregistered tools and unknown arguments before reads", async () => {
    for (const call of [{ id: "x", name: "drop_database", args: {} }, { id: "x", name: "search_team", args: { query: "", actorId: "someone-else" } }]) {
      const { deps } = fixture([{ calls: [call] }]);
      await expect(runAssistant([], deps, AbortSignal.timeout(1000))).rejects.toThrow(/unsupported|invalid/i);
      expect(deps.reads.users).not.toHaveBeenCalled();
    }
  });
  it("rechecks authorization before each tool and stops after role revocation", async () => {
    const { deps } = fixture([{ calls: [{ id: "x", name: "search_team", args: { query: "" } }] }]);
    vi.mocked(deps.authorize).mockResolvedValueOnce({ id, isAdmin: true } as never).mockRejectedValueOnce(new Error("Session ended"));
    await expect(runAssistant([], deps, AbortSignal.timeout(1000))).rejects.toThrow("Session ended");
    expect(deps.model.invoke).toHaveBeenCalledOnce();
    expect(deps.reads.users).not.toHaveBeenCalled();
  });
  it("bounds repeated model/tool steps instead of running forever", async () => {
    const replies = Array.from({ length: 20 }, () => ({ calls: [{ id: "x", name: "search_team", args: { query: "" } }] }));
    const { deps } = fixture(replies);
    await expect(runAssistant([], deps, AbortSignal.timeout(1000))).rejects.toThrow(/limit/i);
    expect(deps.model.invoke).toHaveBeenCalledTimes(8);
  });
  it("redacts secrets in user messages, retrieved content and model replies", async () => {
    const { deps, inputs } = fixture([{ calls: [{ id: "x", name: "search_projects", args: { query: "" } }] }, { text: "password: leaked" }]);
    const result = await runAssistant([{ role: "user", text: "password: pasted", handoffs: [] }], deps, AbortSignal.timeout(1000));
    expect(JSON.stringify(inputs)).not.toMatch(/pasted|hidden|passwordEnc/);
    expect(result.text).not.toContain("leaked");
  });
  it("rejects blank or malformed provider output without claiming success", async () => {
    const { deps } = fixture([{ text: "" }]);
    await expect(runAssistant([], deps, AbortSignal.timeout(1000))).rejects.toThrow(/valid response/i);
  });
  it("requests the missing target instead of returning a broken handoff", async () => {
    const { deps, inputs } = fixture([{ calls: [{ id: "t1", name: "open_admin_operation", args: { operation: "saveSprintAction", targetId: null } }] }, { text: "Which project is this sprint for?" }]);
    const result = await runAssistant([], deps, AbortSignal.timeout(1000));
    expect(result.handoffs).toEqual([]);
    expect(JSON.stringify(inputs[1])).toContain("needs_input");
    expect(deps.reads.project).not.toHaveBeenCalled();
  });
  it("bounds the conversation context before sending it to the provider", async () => {
    const { deps, inputs } = fixture([{ text: "Hello" }]);
    await runAssistant(Array.from({ length: 30 }, () => ({ role: "user", text: "x".repeat(4000), handoffs: [] })), deps, AbortSignal.timeout(1000));
    expect(JSON.stringify(inputs[0]).length).toBeLessThan(32000);
  });
  it("refuses a teammate handoff when the target no longer exists", async () => {
    const { deps } = fixture([{ calls: [{ id: "t1", name: "open_admin_operation", args: { operation: "setWorkDaysAction", targetId: "ffffffffffffffffffffffff" } }] }]);
    await expect(runAssistant([], deps, AbortSignal.timeout(1000))).rejects.toThrow(/teammate/i);
  });
  it("collects missing action inputs in chat and preserves the server-owned draft on the next turn", async () => {
    const { deps, inputs } = fixture([{ calls: [{ id: "draft", name: "prepare_admin_action", args: { operation: "createProjectAction", fields: { name: "Demo Assistant test" } } }] }]);
    deps.actions = { describe: vi.fn(), query: vi.fn(), prepare: vi.fn().mockResolvedValue({ id: "command", operation: "createProjectAction", title: "Create a project", status: "needs_input", fields: { name: "Demo Assistant test" }, missing: [{ field: "startDate", message: "What is the start date?" }, { field: "deadline", message: "What is the end date?" }] }) };
    const result = await runAssistant([{ role: "user", text: "Create a project named Demo Assistant test", handoffs: [] }], deps, AbortSignal.timeout(1000));
    expect(result.text).toMatch(/start date[\s\S]*end date/i);
    expect(result.handoffs).toEqual([]);
    expect(deps.actions.prepare).toHaveBeenCalledWith("createProjectAction", { name: "Demo Assistant test" });
    expect(deps.model.invoke).toHaveBeenCalledOnce();
    expect(JSON.stringify(inputs)).not.toContain("CANNOT perform any mutation");
  });
  it("can resolve the project, assignee and sprint context before preparing a task", async () => {
    const { deps } = fixture([
      { calls: [{ id: "a", name: "describe_admin_action", args: { operation: "createItemAction" } }] },
      { calls: [{ id: "b", name: "search_projects", args: { query: "Accounts" } }] },
      { calls: [{ id: "c", name: "search_team", args: { query: "Person" } }] },
      { calls: [{ id: "d", name: "inspect_project", args: { projectId: id } }] },
      { calls: [{ id: "e", name: "prepare_admin_action", args: { operation: "createItemAction", fields: { title: "Prepare release" } } }] },
    ]);
    deps.actions = { describe: vi.fn().mockReturnValue({ operation: "createItemAction", schema: {} }), query: vi.fn(), prepare: vi.fn().mockResolvedValue({ title: "Create a task", status: "needs_input", missing: [{ field: "estimateHours", message: "What is the estimate?" }] }) };
    expect((await runAssistant([], deps, AbortSignal.timeout(1000))).text).toContain("estimate");
    expect(deps.actions.prepare).toHaveBeenCalledOnce();
  });
  it("cancels a draft for a conversational cancellation without claiming it was executed", async () => {
    const { deps } = fixture([{ calls: [{ id: "cancel", name: "cancel_admin_action", args: {} }] }]);
    deps.actions = { describe: vi.fn(), query: vi.fn(), prepare: vi.fn(), cancel: vi.fn().mockResolvedValue({ title: "Create a project", status: "cancelled", result: { text: "Create a project cancelled. No action was executed." } }) };
    const result = await runAssistant([{ role: "user", text: "Never mind, don't create it", handoffs: [] }], deps, AbortSignal.timeout(1000));
    expect(result.text).toMatch(/cancelled.*No action was executed/i);
    expect(result.text).not.toMatch(/ready|confirm/i);
    expect(deps.actions.prepare).not.toHaveBeenCalled();
  });
  it("repairs a read-only query contract inside the same bounded model turn", async () => {
    const { deps, inputs } = fixture([
      { calls: [{ id: "wrong", name: "run_admin_query", args: { operation: "dailyReport", fields: { reportDate: "2026-11-26" } } }] },
      { calls: [{ id: "fixed", name: "run_admin_query", args: { operation: "dailyReport", fields: { date: "2026-11-26" } } }] },
      { text: "The report is ready." },
    ]);
    deps.actions = { describe: vi.fn().mockReturnValue({ schema: { properties: { date: { type: "string", format: "date" } } } }), prepare: vi.fn(), query: vi.fn().mockRejectedValueOnce(new OperationInputError("dailyReport", [{ field: "reportDate", message: "Unknown field" }])).mockResolvedValueOnce({ status: "read_result", data: { workedMin: 60 } }) };
    expect((await runAssistant([], deps, AbortSignal.timeout(1000))).text).toBe("The report is ready.");
    expect(JSON.stringify(inputs)).toContain("invalid_action_contract");
    expect(deps.actions.query).toHaveBeenLastCalledWith("dailyReport", { date: "2026-11-26" }); expect(deps.actions.prepare).not.toHaveBeenCalled();
  });
});
