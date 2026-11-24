// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { createAssistantModel } from "./model";
import { runAssistant, type AgentDependencies } from "./agent";
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("preserves Responses reasoning and function-call state through the real LangChain adapter", async () => {
  vi.stubEnv("ADMIN_ASSISTANT_ENABLED", "true"); vi.stubEnv("OPENAI_API_KEY", "fixture-key"); vi.stubEnv("OPENAI_MODEL", "configured-model");
  const requests: Record<string, unknown>[] = [];
  const outputs = [
    [{ type: "reasoning", id: "rs_fixture", summary: [], encrypted_content: "opaque-reasoning-fixture" }, { type: "function_call", id: "fc_fixture", call_id: "call_fixture", name: "search_team", arguments: '{"query":""}', status: "completed" }],
    [{ type: "message", id: "msg_fixture", role: "assistant", status: "completed", content: [{ type: "output_text", text: "No teammates were found.", annotations: [] }] }],
  ];
  vi.stubGlobal("fetch", vi.fn(async (_url, init) => {
    requests.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ id: `resp_${requests.length}`, object: "response", created_at: 1795536000, model: "configured-model", status: "completed", output: outputs.shift(), usage: { input_tokens: 10, output_tokens: 10, total_tokens: 20, input_tokens_details: {}, output_tokens_details: {} } }), { headers: { "content-type": "application/json" } });
  }));
  const result = await runAssistant([{ role: "user", text: "Show the team", handoffs: [] }], {
    authorize: async () => ({ id: "admin", isAdmin: true }), reads: { users: async () => [] },
    model: createAssistantModel(), today: "2026-11-24", timezone: "Asia/Kolkata",
  } as unknown as AgentDependencies, AbortSignal.timeout(5000));
  expect(result).toEqual({ text: "No teammates were found.", handoffs: [] });
  expect(requests).toHaveLength(2);
  expect(requests[0]).toMatchObject({ store: false, include: ["reasoning.encrypted_content"] });
  expect(requests[0].tools).toEqual(expect.arrayContaining([expect.objectContaining({ name: "prepare_admin_action", strict: false })]));
  expect(requests[1].input).toEqual(expect.arrayContaining([
    expect.objectContaining({ type: "reasoning", id: "rs_fixture", encrypted_content: "opaque-reasoning-fixture" }),
    expect.objectContaining({ type: "function_call", call_id: "call_fixture", name: "search_team" }),
    expect.objectContaining({ type: "function_call_output", call_id: "call_fixture" }),
  ]));
  expect(JSON.stringify(result)).not.toContain("opaque-reasoning-fixture");
});
