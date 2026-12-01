// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ connect: vi.fn(), find: vi.fn(), check: vi.fn() }));
vi.mock("@/server/db", () => ({ connectDb: m.connect }));
vi.mock("@/server/work", () => ({ getRunningLog: m.check }));
vi.mock("@/server/models", () => ({ TimeLog: { find: () => ({ lean: m.find }) } }));
import { GET } from "./route";

beforeEach(() => { vi.resetAllMocks(); vi.stubEnv("CRON_SECRET", "test-secret"); });
afterEach(() => vi.unstubAllEnvs());

it("rejects a missing or invalid cron secret before touching timers", async () => {
  for (const secret of ["test-secret", ""]) {
    vi.stubEnv("CRON_SECRET", secret);
    const response = await GET(new Request("https://local.invalid/api/cron/timers"));
    expect(response.status).toBe(401);
  }
  expect(m.connect).not.toHaveBeenCalled();
});

it("checks every task for unattended timers without requiring an open browser", async () => {
  m.find.mockResolvedValue([{ userId: "dev", workItemId: "confirmed" }, { userId: "dev", workItemId: "forgotten" }]);
  m.check.mockImplementation(async (user, item) => user === "dev" && item === "confirmed" ? { endedAt: null } : null);
  const response = await GET(new Request("https://local.invalid/api/cron/timers", { headers: { authorization: "Bearer test-secret" } }));
  expect(await response.json()).toEqual({ checked: 2, autoPaused: 1 });
  expect(m.check.mock.calls).toEqual([["dev", "confirmed"], ["dev", "forgotten"]]);
});
