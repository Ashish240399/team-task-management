// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const auth = vi.hoisted(() => ({ current: vi.fn() }));
vi.mock("@/server/auth", () => ({ getCurrentUser: auth.current }));
beforeEach(() => auth.current.mockResolvedValue({ sessionExpiresAt: 1795656600000 }));

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

it("returns the build marker and session expiry to an authenticated user without caching", async () => {
  vi.stubEnv("NEXT_PUBLIC_APP_VERSION", "deployment-a");
  vi.resetModules();
  const { GET } = await import("./route");
  const response = await GET();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ version: "deployment-a", sessionExpiresAt: 1795656600000, serverNow: expect.any(Number) });
  expect(response.headers.get("Cache-Control")).toMatch(/no-store/);
  expect(response.headers.get("CDN-Cache-Control")).toBe("no-store");
  expect(response.headers.get("Vercel-CDN-Cache-Control")).toBe("no-store");
});
it("rejects an ended session and clears its cookie instead of exposing a version response", async () => {
  auth.current.mockResolvedValue(null);
  const { GET } = await import("./route");
  const response = await GET();
  expect(response.status).toBe(401);
  expect(response.headers.get("set-cookie")).toContain("tt_session=");
});
