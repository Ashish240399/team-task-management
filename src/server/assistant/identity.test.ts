// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ actor: vi.fn(), session: vi.fn(), user: vi.fn(), cookie: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: m.cookie }) }));
vi.mock("@/server/auth", () => ({ adminActor: m.actor, getCurrentUser: m.actor }));
vi.mock("@/server/models", () => ({ Session: { exists: m.session }, User: { exists: m.user } }));
import { assistantIdentity, verifyAssistantIdentity } from "./identity";
import { hashToken } from "@/lib/domain/session";
beforeEach(() => { vi.resetAllMocks(); m.actor.mockResolvedValue({ id: "admin", isAdmin: true }); m.session.mockResolvedValue({ _id: "session" }); m.user.mockResolvedValue({ _id: "admin" }); });
it("binds chats to a hashed server cookie, never a supplied actor", async () => {
  m.cookie.mockReturnValue({ value: "session-cookie" });
  expect(await assistantIdentity()).toEqual({ userId: "admin", sessionHash: hashToken("session-cookie") });
  expect(m.session).toHaveBeenCalledWith(expect.objectContaining({ userId: "admin", tokenHash: hashToken("session-cookie"), expiresAt: { $gt: expect.any(Date) } }));
});
it("returns authentication failure for a signed-out user and permission failure for a non-admin", async () => {
  m.actor.mockResolvedValue(null);
  await expect(assistantIdentity()).rejects.toMatchObject({ status: 401 });
  m.actor.mockResolvedValue({ id: "member", isAdmin: false });
  await expect(assistantIdentity()).rejects.toMatchObject({ status: 403 });
});
it("rejects a Product Manager's direct Assistant request", async () => {
  m.actor.mockResolvedValue({ id: "pm", roles: ["product_manager"], isAdmin: false });
  await expect(assistantIdentity()).rejects.toMatchObject({ status: 403 });
  expect(m.session).not.toHaveBeenCalled();
});
it("rejects an expired/forced-out session despite a cached actor", async () => {
  m.session.mockResolvedValue(null);
  await expect(verifyAssistantIdentity({ userId: "admin", sessionHash: "hash" })).rejects.toMatchObject({ status: 401 });
});
it("rejects revoked roles and inactive accounts despite a cached actor", async () => {
  m.user.mockResolvedValue(null);
  await expect(verifyAssistantIdentity({ userId: "admin", sessionHash: "hash" })).rejects.toMatchObject({ status: 401 });
  expect(m.user).toHaveBeenCalledWith({ _id: "admin", isActive: true, roles: "admin" });
});
it("checks session and role sequentially so confirmation can reuse a MongoDB transaction session", async () => {
  const order: string[] = [];
  m.session.mockImplementation(async () => { order.push("session:start"); await Promise.resolve(); order.push("session:done"); return { _id: "session" }; });
  m.user.mockImplementation(async () => { order.push("user"); return { _id: "admin" }; });
  await verifyAssistantIdentity({ userId: "admin", sessionHash: "hash" });
  expect(order).toEqual(["session:start", "session:done", "user"]);
});
