import { beforeEach, expect, it, vi } from "vitest";
const redirect = vi.hoisted(() => vi.fn());
vi.mock("./session-navigation", () => ({ redirectToLogin: redirect }));
import { authenticatedFetch } from "./api-client";
beforeEach(() => { vi.clearAllMocks(); });
it("sends the session cookie on same-origin API calls", async () => {
  const network = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ ok: true }));
  await authenticatedFetch("/api/admin-assistant", { method: "POST", body: "{}" });
  expect(network).toHaveBeenCalledWith("/api/admin-assistant", expect.objectContaining({ credentials: "same-origin", method: "POST", body: "{}" }));
});
it("redirects on expired authentication but preserves role and transient errors", async () => {
  const network = vi.spyOn(globalThis, "fetch");
  for (const status of [403, 503, 401]) {
    network.mockResolvedValueOnce(new Response(null, { status }));
    expect((await authenticatedFetch("/api/export")).status).toBe(status);
    expect(redirect).toHaveBeenCalledTimes(status === 401 ? 1 : 0);
  }
});
