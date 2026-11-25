// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

it("returns only the public build marker with no browser or CDN caching", async () => {
  vi.stubEnv("NEXT_PUBLIC_APP_VERSION", "deployment-a");
  vi.resetModules();
  const { GET } = await import("./route");
  const response = await GET();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ version: "deployment-a" });
  expect(response.headers.get("Cache-Control")).toMatch(/no-store/);
  expect(response.headers.get("CDN-Cache-Control")).toBe("no-store");
  expect(response.headers.get("Vercel-CDN-Cache-Control")).toBe("no-store");
});
