// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ config: vi.fn(), bind: vi.fn(), invoke: vi.fn() }));
vi.mock("@langchain/openai", () => ({ ChatOpenAI: class { constructor(config: unknown) { m.config(config); } bindTools(tools: unknown, options: unknown) { m.bind(tools, options); return { invoke: m.invoke }; } } }));
import { AIMessage } from "@langchain/core/messages";
import { createAssistantModel } from "./model";
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });
it("uses server configuration, bounded output, no retries, and Responses without storage", async () => {
  vi.stubEnv("ADMIN_ASSISTANT_ENABLED", "true"); vi.stubEnv("OPENAI_API_KEY", "fixture-key"); vi.stubEnv("OPENAI_MODEL", "configured-model");
  m.invoke.mockResolvedValue(new AIMessage({ content: "hello", tool_calls: [] }));
  const signal = AbortSignal.timeout(1000);
  expect(await createAssistantModel().invoke([{ role: "user", text: "hi" }], signal)).toMatchObject({ text: "hello", calls: [] });
  expect(m.config).toHaveBeenCalledWith(expect.objectContaining({ model: "configured-model", maxRetries: 0, maxTokens: 1500, useResponsesApi: true, modelKwargs: { store: false } }));
  expect(m.bind).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ function: expect.objectContaining({ name: "search_team" }) })]), expect.objectContaining({ parallel_tool_calls: false }));
  expect(m.invoke).toHaveBeenCalledWith(expect.any(Array), expect.objectContaining({ signal, callbacks: [] }));
});
it("rejects malformed tool calls instead of silently reporting a text answer", async () => {
  vi.stubEnv("ADMIN_ASSISTANT_ENABLED", "true"); vi.stubEnv("OPENAI_API_KEY", "fixture-key"); vi.stubEnv("OPENAI_MODEL", "configured-model");
  m.invoke.mockResolvedValue(new AIMessage({ content: "done", invalid_tool_calls: [{ name: "search_team", args: "{broken", error: "invalid" }] }));
  await expect(createAssistantModel().invoke([], AbortSignal.timeout(1000))).rejects.toThrow(/invalid tool/i);
});
