import { describe, it, expect } from "vitest";
import { newSessionToken, hashToken, sessionExpiry } from "./session";

describe("daily session policy", () => {
  it.each([
    ["2026-11-25T00:00:00Z", "2026-11-25T01:30:00Z"],
    ["2026-11-25T01:29:59.999Z", "2026-11-25T01:30:00Z"],
    ["2026-11-25T01:30:00Z", "2026-11-26T01:30:00Z"],
    ["2026-11-25T04:30:00Z", "2026-11-26T01:30:00Z"],
    ["2026-12-31T20:00:00Z", "2027-01-01T01:30:00Z"],
    ["2028-02-28T20:00:00Z", "2028-02-29T01:30:00Z"],
  ])("expires at the next 7am IST for login at %s, regardless of old remember preference", (loginAt, expiry) => {
    expect(sessionExpiry(true, new Date(loginAt))).toEqual(new Date(expiry));
    expect(sessionExpiry(false, new Date(loginAt))).toEqual(new Date(expiry));
  });
  it("creates unguessable tokens and stores only a hash", () => {
    const t = newSessionToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newSessionToken()).not.toBe(t);
    expect(hashToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(t)).toBe(hashToken(t));
    expect(hashToken(t)).not.toContain(t);
  });
});
