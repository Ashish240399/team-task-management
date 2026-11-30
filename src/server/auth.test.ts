// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ cookie: vi.fn(), set: vi.fn(), remove: vi.fn(), connect: vi.fn(), create: vi.fn(), deleteSession: vi.fn(), aggregate: vi.fn(), find: vi.fn(), compare: vi.fn(), save: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("react", () => ({ cache: <T,>(fn: T) => fn }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: m.cookie, set: m.set, delete: m.remove }), headers: async () => new Headers({ "user-agent": "auth-test" }) }));
vi.mock("@/server/db", () => ({ connectDb: m.connect }));
vi.mock("bcryptjs", () => ({ default: { compare: m.compare } }));
vi.mock("@/server/models", () => ({ Session: { create: m.create, aggregate: m.aggregate, deleteOne: m.deleteSession }, User: { exists: async () => true, findOne: m.find, collection: { name: "users" } } }));
import { actor, adminActor, getCurrentUser, login, logout, requireBusinessPage, requireAdminPage } from "./auth";
import { hashToken, SESSION_COOKIE } from "@/lib/domain/session";
import { createSessionToken, verifySessionToken } from "@/lib/domain/session-token";

const secret = "auth-test-server-secret-".repeat(3);
const now = new Date("2026-11-25T08:00:00Z");
const user = { _id: "admin-id", username: "admin", name: "Admin", roles: ["admin"], isActive: true, passwordHash: "hash", failedLogins: 0, lockedUntil: null, capacityHoursPerDay: 8, save: m.save };
beforeEach(() => {
  vi.clearAllMocks(); vi.useFakeTimers(); vi.setSystemTime(now); vi.stubEnv("CREDENTIAL_ENC_KEY", secret);
  m.cookie.mockReturnValue(undefined);
  m.find.mockResolvedValue({ ...user }); m.compare.mockResolvedValue(true); m.save.mockResolvedValue(undefined); m.aggregate.mockResolvedValue([{ user }]);
});
it("rotates the browser's previous token on successful login and revokes the new token on logout", async () => {
  const active = new Set<string>();
  m.create.mockImplementation(async row => { active.add(row.tokenHash); });
  m.deleteSession.mockImplementation(async filter => { active.delete(filter.tokenHash); });
  m.aggregate.mockImplementation(async pipeline => active.has(pipeline[0].$match.tokenHash) ? [{ user }] : []);
  await login("admin", "correct-password", true);
  const previous = m.set.mock.calls[0][1];
  m.cookie.mockReturnValue({ value: previous });
  await login("admin", "correct-password", true);
  const latest = m.set.mock.calls[1][1];
  expect(latest).not.toBe(previous);
  expect(await getCurrentUser()).toBeNull(); // replay the old cookie
  m.cookie.mockReturnValue({ value: latest });
  expect(await getCurrentUser()).toMatchObject({ id: "admin-id" });
  await logout();
  expect(m.remove).toHaveBeenCalledWith(SESSION_COOKIE);
  expect(await getCurrentUser()).toBeNull(); // replay the logged-out cookie
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

it("issues a signed per-login token with matching server record and 7am cookie expiry", async () => {
  await login("admin", "correct-password", true);
  const [name, token, options] = m.set.mock.calls[0];
  expect(name).toBe(SESSION_COOKIE);
  expect(await verifySessionToken(token, secret, now)).toEqual({ expiresAt: new Date("2026-11-26T01:30:00Z").getTime() });
  expect(options).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/", expires: new Date("2026-11-26T01:30:00Z") });
  expect(m.create).toHaveBeenCalledWith(expect.objectContaining({ userId: "admin-id", tokenHash: hashToken(token), authVersion: 2, expiresAt: options.expires }));
});
it("does not issue a token when login credentials are rejected", async () => {
  m.compare.mockResolvedValue(false);
  await expect(login("admin", "wrong-password", false)).rejects.toThrow(/password/i);
  expect(m.create).not.toHaveBeenCalled(); expect(m.set).not.toHaveBeenCalled();
});
it("computes expiry at successful issuance if login crosses the morning cutoff", async () => {
  vi.setSystemTime(new Date("2026-11-26T01:29:59.999Z"));
  m.save.mockImplementation(async () => { vi.setSystemTime(new Date("2026-11-26T01:30:00.001Z")); });
  await login("admin", "correct-password", false);
  expect(m.set.mock.calls[0][2].expires).toEqual(new Date("2026-11-27T01:30:00Z"));
});
it("rejects legacy cookies without trusting an existing server session", async () => {
  m.cookie.mockReturnValue({ value: "legacy-session-key" });
  expect(await getCurrentUser()).toBeNull();
  expect(m.aggregate).not.toHaveBeenCalled();
});
it("checks the active current-policy server session after validating the signed token", async () => {
  const token = await createSessionToken("a".repeat(43), new Date("2026-11-26T01:30:00Z"), secret);
  m.cookie.mockReturnValue({ value: token });
  expect(await getCurrentUser()).toMatchObject({ id: "admin-id", isAdmin: true, sessionExpiresAt: new Date("2026-11-26T01:30:00Z").getTime() });
  expect(m.aggregate.mock.calls[0][0][0].$match).toMatchObject({ tokenHash: hashToken(token), authVersion: 2, expiresAt: { $gt: expect.any(Date) } });
  m.aggregate.mockResolvedValue([]);
  expect(await getCurrentUser()).toBeNull();
});

it("lets Product Managers read business pages while rejecting mutation actors and admin pages", async () => {
  const token = await createSessionToken("b".repeat(43), new Date("2026-11-26T01:30:00Z"), secret);
  m.cookie.mockReturnValue({ value: token });
  m.aggregate.mockResolvedValue([{ user: { ...user, _id: "pm-id", roles: ["product_manager"] } }]);
  expect(await requireBusinessPage()).toMatchObject({ id: "pm-id", isAdmin: false });
  expect(await actor({ allowReadOnly: true })).toMatchObject({ id: "pm-id" });
  await expect(actor()).rejects.toThrow(/read.only/i);
  await expect(adminActor()).rejects.toThrow();
  await expect(requireAdminPage()).rejects.toThrow();
});
