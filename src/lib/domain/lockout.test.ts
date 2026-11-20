import { describe, it, expect } from "vitest";
import { recordFailedLogin, isLocked, MAX_FAILED_LOGINS, LOCK_MINUTES } from "./lockout";

const now = new Date("2026-11-21T10:00:00Z");

describe("login lockout", () => {
  it("locks after 5 wrong passwords in a row for 15 minutes", () => {
    expect(MAX_FAILED_LOGINS).toBe(5);
    expect(LOCK_MINUTES).toBe(15);
    let state = { failedLogins: 0, lockedUntil: null as Date | null };
    for (let i = 0; i < 4; i++) state = recordFailedLogin(state, now);
    expect(state.lockedUntil).toBeNull();
    state = recordFailedLogin(state, now);
    expect(state.lockedUntil).toEqual(new Date("2026-11-21T10:15:00Z"));
    expect(state.failedLogins).toBe(0);
  });

  it("reports locked only until lockedUntil", () => {
    const lockedUntil = new Date("2026-11-21T10:15:00Z");
    expect(isLocked({ lockedUntil }, now)).toBe(true);
    expect(isLocked({ lockedUntil }, new Date("2026-11-21T10:15:01Z"))).toBe(false);
    expect(isLocked({ lockedUntil: null }, now)).toBe(false);
  });
});
