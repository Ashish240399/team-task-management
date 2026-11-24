// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { assistantAvailability } from "./policy";
afterEach(() => vi.unstubAllEnvs());
it("requires explicit activation and both server credentials", () => {
  vi.stubEnv("ADMIN_ASSISTANT_ENABLED", "false");
  expect(assistantAvailability().enabled).toBe(false);
  vi.stubEnv("ADMIN_ASSISTANT_ENABLED", "true"); vi.stubEnv("OPENAI_API_KEY", "");
  expect(assistantAvailability().enabled).toBe(false);
  vi.stubEnv("OPENAI_API_KEY", "placeholder"); vi.stubEnv("OPENAI_MODEL", "");
  expect(assistantAvailability().enabled).toBe(false);
});
it("blocks legacy tracing as well as modern LangSmith tracing", () => {
  vi.stubEnv("ADMIN_ASSISTANT_ENABLED", "true"); vi.stubEnv("OPENAI_API_KEY", "placeholder"); vi.stubEnv("OPENAI_MODEL", "configured");
  vi.stubEnv("LANGCHAIN_TRACING", "true");
  expect(assistantAvailability().enabled).toBe(false);
});
