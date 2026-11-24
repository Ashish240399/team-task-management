// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  generatePasswordAction: vi.fn(), createUserAction: vi.fn(), updateUserAction: vi.fn(),
  revealPasswordAction: vi.fn(), resetPasswordAction: vi.fn(), setActiveAction: vi.fn(),
  unlockAction: vi.fn(), forceLogoutAction: vi.fn(), changeOwnCredentialsAction: vi.fn(),
  addLeaveAction: vi.fn(), deleteLeaveAction: vi.fn(), updateSettingsAction: vi.fn(), setWorkDaysAction: vi.fn(),
  markReadAction: vi.fn(), unreadCountAction: vi.fn(), adminActor: vi.fn(), logout: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/app/actions/users", () => m);
vi.mock("@/app/actions/admin", () => m);
vi.mock("@/app/actions/notifications", () => m);
vi.mock("@/server/auth", () => ({ adminActor: m.adminActor, logout: m.logout, UserError: class extends Error {} }));

import { accessOperations } from "./operations-access";

const userId = "64b7f0c2a1b2c3d4e5f60718";
const leaveId = "64b7f0c2a1b2c3d4e5f60719";
const operation = (id: string) => {
  const found = accessOperations.find(op => op.id === id);
  if (!found) throw new Error(`Missing operation ${id}`);
  return found;
};

beforeEach(() => {
  vi.resetAllMocks();
  for (const fn of Object.values(m)) fn.mockResolvedValue({ ok: true, data: "boundary result" });
});

describe("account and administration operation routing", () => {
  it("normalizes a new user with the shared defaults and keeps its password secure", async () => {
    const op = operation("createUserAction");
    expect(op).toMatchObject({ mode: "secure", secretFields: ["password"] });
    expect(await op.execute!({ name: " Ana ", username: " ANA ", roles: ["member", "qa"], password: "new-secret" }))
      .toEqual({ ok: true, data: "boundary result" });
    expect(m.createUserAction).toHaveBeenCalledExactlyOnceWith({ name: "Ana", username: "ana", roles: ["member", "qa"], password: "new-secret", capacityHoursPerDay: 8 });
  });

  it("separates a selected user ID from the update payload and preserves coercion", async () => {
    await operation("updateUserAction").execute!({ userId, name: " Ana ", roles: ["qa"], capacityHoursPerDay: "6" });
    expect(m.updateUserAction).toHaveBeenCalledExactlyOnceWith(userId, { name: "Ana", roles: ["qa"], capacityHoursPerDay: 6 });
  });

  it.each([
    ["generatePasswordAction", {}, []],
    ["revealPasswordAction", { userId }, [userId]],
    ["resetPasswordAction", { userId, password: "replacement" }, [userId, "replacement"]],
    ["setActiveAction", { userId, isActive: false }, [userId, false]],
    ["unlockAction", { userId }, [userId]],
    ["forceLogoutAction", { userId }, [userId]],
    ["deleteLeaveAction", { leaveId }, [leaveId]],
    ["setWorkDaysAction", { userId, workDays: [1, 3, 5] }, [userId, [1, 3, 5]]],
    ["unreadCountAction", {}, []],
    ["markReadAction", {}, [undefined]],
    ["markReadAction", { notificationIds: [leaveId, userId] }, [[leaveId, userId]]],
    ["markReadAction", { notificationIds: leaveId }, [leaveId]],
  ] as const)("routes %s to its existing boundary", async (id, input, args) => {
    expect(await operation(id).execute!({ ...input })).toEqual({ ok: true, data: "boundary result" });
    expect(m[id]).toHaveBeenCalledExactlyOnceWith(...args);
  });

  it("preserves shared leave range validation and explicit company holidays", async () => {
    const op = operation("addLeaveAction");
    expect(op.schema.safeParse({ userId, from: "2026-12-02", to: "2026-12-01" }).success).toBe(false);
    await op.execute!({ userId: null, from: "2026-12-02", to: "2026-12-03" });
    expect(m.addLeaveAction).toHaveBeenCalledExactlyOnceWith({ userId: null, from: "2026-12-02", to: "2026-12-03", note: "" });
  });

  it("routes all settings fields using the shared numeric validation", async () => {
    await operation("updateSettingsAction").execute!({ autoPauseHours: "4", deadlineBufferDays: 2, overEstimateRemainderPct: 20, withinEstimateTolerancePct: 10, defaultHoursPerDay: 8, defaultWorkDays: [1, 2, 3, 4, 5] });
    expect(m.updateSettingsAction).toHaveBeenCalledExactlyOnceWith({ autoPauseHours: 4, deadlineBufferDays: 2, overEstimateRemainderPct: 20, withinEstimateTolerancePct: 10, defaultHoursPerDay: 8, defaultWorkDays: [1, 2, 3, 4, 5] });
    expect(operation("updateSettingsAction").schema.safeParse({ autoPauseHours: 0 }).success).toBe(false);
  });

  it("normalizes own username and passes password values only through secure fields", async () => {
    const op = operation("changeOwnCredentialsAction");
    expect(op).toMatchObject({ mode: "secure", secretFields: ["currentPassword", "newPassword"] });
    await op.execute!({ username: " TEAM.LEAD ", currentPassword: "current-secret", newPassword: "new-secret" });
    expect(m.changeOwnCredentialsAction).toHaveBeenCalledExactlyOnceWith({ username: "team.lead", currentPassword: "current-secret", newPassword: "new-secret" });
    expect(op.schema.safeParse({ username: "admin", currentPassword: "current-secret" }).success).toBe(true);
    expect(op.schema.safeParse({ username: "admin", currentPassword: "current-secret", newPassword: "short" }).success).toBe(false);
  });

  it.each([
    ["createUserAction", { name: "Ana", username: "ana", roles: ["admin"], password: "new-secret" }],
    ["resetPasswordAction", { userId, password: "short" }],
    ["setActiveAction", { userId, isActive: "false" }],
    ["unlockAction", { userId: "arbitrary-name" }],
    ["setWorkDaysAction", { userId, workDays: [] }],
    ["setWorkDaysAction", { userId, workDays: [1.5] }],
    ["setWorkDaysAction", { userId, workDays: [7] }],
    ["markReadAction", { notificationIds: ["invalid"] }],
    ["changeOwnCredentialsAction", { username: "bad username", currentPassword: "current-secret" }],
    ["changeOwnCredentialsAction", { username: "admin", currentPassword: "" }],
  ])("rejects invalid %s payloads before execution", async (id, input) => {
    await expect(operation(id).execute!(input)).rejects.toThrow();
    expect(m[id as keyof typeof m]).not.toHaveBeenCalled();
  });

  it("rejects unknown model fields in every adapter", () => {
    for (const op of accessOperations) {
      expect(op.schema.safeParse({ forged: "value" }).success, op.id).toBe(false);
    }
    expect(operation("updateUserAction").schema.safeParse({ userId, name: "Ana", roles: ["member"], password: "no", username: "newname" }).success).toBe(false);
  });
});

describe("sensitive and browser workflow metadata", () => {
  it("marks password outputs secure and notification counts read only", () => {
    expect(operation("generatePasswordAction").mode).toBe("secure");
    expect(operation("revealPasswordAction").mode).toBe("secure");
    expect(operation("resetPasswordAction")).toMatchObject({ mode: "secure", secretFields: ["password"] });
    expect(operation("unreadCountAction").readOnly).toBe(true);
    expect(operation("markReadAction").readOnly).not.toBe(true);
  });

  it.each([
    ["savePushSubscriptionAction", "push"], ["deletePushSubscriptionAction", "push"], ["exportData", "export"],
  ])("keeps %s at its authenticated browser boundary", (id, browser) => {
    const op = operation(id);
    expect(op).toMatchObject({ mode: "browser", browser });
    expect(op.execute).toBeUndefined();
    expect(op.schema.parse({})).toEqual({});
    expect(op.schema.safeParse({ endpoint: "https://forged.test" }).success).toBe(false);
  });

  it("authenticates signout and calls the session service without route redirects", async () => {
    m.logout.mockResolvedValue(undefined);
    expect(await operation("logoutAction").execute!({})).toEqual({ ok: true, data: undefined });
    expect(m.adminActor).toHaveBeenCalledExactlyOnceWith();
    expect(m.logout).toHaveBeenCalledExactlyOnceWith();
    expect(m.adminActor.mock.invocationCallOrder[0]).toBeLessThan(m.logout.mock.invocationCallOrder[0]);
  });

  it("does not sign out an unauthenticated request", async () => {
    const { UserError } = await import("@/server/auth");
    m.adminActor.mockRejectedValue(new UserError("Your session has ended."));
    expect(await operation("logoutAction").execute!({})).toEqual({ ok: false, error: "Your session has ended." });
    expect(m.logout).not.toHaveBeenCalled();
  });

  it("passes original action errors through without inventing success", async () => {
    m.setActiveAction.mockResolvedValue({ ok: false, error: "You can't deactivate yourself." });
    expect(await operation("setActiveAction").execute!({ userId, isActive: false })).toEqual({ ok: false, error: "You can't deactivate yourself." });
  });
});
