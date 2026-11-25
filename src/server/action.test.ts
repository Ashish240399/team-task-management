import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ logout: vi.fn(), redirect: vi.fn(() => { throw new Error("redirect-login"); }) }));
vi.mock("./auth", () => ({ UserError: class UserError extends Error {}, logout: m.logout }));
vi.mock("next/navigation", () => ({ redirect: m.redirect }));
import { run } from "./action";
import { UserError } from "./auth";
it("logs out and redirects an ended server-action session", async () => {
  await expect(run(async () => { throw Object.assign(new UserError("Session ended"), { code: "SESSION_EXPIRED" }); })).rejects.toThrow("redirect-login");
  expect(m.logout).toHaveBeenCalled();
  expect(m.redirect).toHaveBeenCalledWith("/login");
});
it("keeps permission errors as form messages", async () => {
  expect(await run(async () => { throw new UserError("Only the admin can do that."); })).toEqual({ ok: false, error: "Only the admin can do that." });
});
