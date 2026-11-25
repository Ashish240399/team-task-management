// @vitest-environment node
import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
const m = vi.hoisted(() => ({ admin: vi.fn(), find: vi.fn(), exists: vi.fn(), save: vi.fn(), revoke: vi.fn(), audit: vi.fn(), cookie: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: m.cookie }) }));
vi.mock("@/server/auth", () => ({ adminActor: m.admin, logout: vi.fn(), UserError: class UserError extends Error {} }));
vi.mock("@/server/db", () => ({ connectDb: vi.fn() }));
vi.mock("@/server/planning-transaction", () => ({ withMutationTransaction: async (work: () => Promise<unknown>) => work() }));
vi.mock("@/server/models", () => ({ User: { findById: m.find, exists: m.exists }, Session: { deleteMany: m.revoke } }));
vi.mock("@/server/audit", () => ({ audit: m.audit }));
vi.mock("@/server/work", () => ({ getSettings: vi.fn() }));
import { changeOwnCredentialsAction } from "./users";
import { UserError } from "@/server/auth";
import { decryptSecret } from "@/lib/domain/credentials";
import { hashToken } from "@/lib/domain/session";

const encKey = Buffer.alloc(32, 7).toString("base64");
let oldHash: string;
let user: { _id: string; username: string; passwordHash: string; passwordEnc?: string; save: typeof m.save };
beforeAll(async () => { oldHash = await bcrypt.hash("existing-fixture-password", 4); });
beforeEach(() => {
  vi.clearAllMocks(); vi.stubEnv("CREDENTIAL_ENC_KEY", encKey);
  user = { _id: "own-admin", username: "admin", passwordHash: oldHash, save: m.save };
  m.admin.mockResolvedValue({ id: "own-admin", isAdmin: true }); m.find.mockResolvedValue(user); m.exists.mockResolvedValue(false);
  m.cookie.mockReturnValue({ value: "current-browser-token" });
});

it("updates only the signed-in admin's password and revokes other tokens while keeping the current cutoff", async () => {
  const result = await changeOwnCredentialsAction({ username: "admin", currentPassword: "existing-fixture-password", newPassword: "replacement-fixture-password" });
  expect(result.ok).toBe(true);
  expect(m.find).toHaveBeenCalledWith("own-admin");
  expect(await bcrypt.compare("replacement-fixture-password", user.passwordHash)).toBe(true);
  expect(await bcrypt.compare("existing-fixture-password", user.passwordHash)).toBe(false);
  expect(decryptSecret(user.passwordEnc!, encKey)).toBe("replacement-fixture-password");
  expect(m.save).toHaveBeenCalledOnce();
  expect(m.revoke).toHaveBeenCalledWith({ userId: "own-admin", tokenHash: { $ne: hashToken("current-browser-token") } });
  expect(m.audit).toHaveBeenCalledWith("own-admin", "credential", "own-admin", "change_own", { username: "admin" }, { username: "admin", passwordChanged: true });
  expect(JSON.stringify(m.audit.mock.calls)).not.toMatch(/fixture-password|passwordHash|passwordEnc/);
});
it("rejects the wrong current password without writing or revoking sessions", async () => {
  expect(await changeOwnCredentialsAction({ username: "admin", currentPassword: "incorrect", newPassword: "replacement-fixture-password" })).toEqual({ ok: false, error: "Your current password is wrong." });
  expect(m.save).not.toHaveBeenCalled(); expect(m.revoke).not.toHaveBeenCalled(); expect(m.audit).not.toHaveBeenCalled();
});
it("denies a non-admin before reading or changing any credentials", async () => {
  m.admin.mockRejectedValue(new UserError("Only the admin can do that."));
  expect(await changeOwnCredentialsAction({ username: "admin", currentPassword: "existing-fixture-password", newPassword: "replacement-fixture-password" })).toEqual({ ok: false, error: "Only the admin can do that." });
  expect(m.find).not.toHaveBeenCalled(); expect(m.save).not.toHaveBeenCalled();
});
it.each([
  [{ username: "admin", currentPassword: "existing-fixture-password", newPassword: "short" }, /at least 8/],
  [{ username: "bad name", currentPassword: "existing-fixture-password" }, /Username/],
  [{ username: "admin", currentPassword: "" }, /Enter your current password/],
])("validates credential input %j before saving", async (input, message) => {
  expect(await changeOwnCredentialsAction(input)).toMatchObject({ ok: false, error: expect.stringMatching(message) });
  expect(m.save).not.toHaveBeenCalled(); expect(m.revoke).not.toHaveBeenCalled();
});
it("supports a username-only edit without changing passwords or revoking sessions", async () => {
  expect((await changeOwnCredentialsAction({ username: " TEAM.LEAD ", currentPassword: "existing-fixture-password" })).ok).toBe(true);
  expect(user.username).toBe("team.lead"); expect(user.passwordHash).toBe(oldHash); expect(m.revoke).not.toHaveBeenCalled();
});
it("does not replace a username already owned by somebody else", async () => {
  m.exists.mockResolvedValue(true);
  expect(await changeOwnCredentialsAction({ username: "another-admin", currentPassword: "existing-fixture-password", newPassword: "replacement-fixture-password" })).toMatchObject({ ok: false, error: expect.stringMatching(/taken/) });
  expect(m.save).not.toHaveBeenCalled(); expect(m.revoke).not.toHaveBeenCalled();
});
