import { describe, it, expect } from "vitest";
import { newSessionToken, hashToken, sessionExpiry } from "./session";

describe("sessions (AUTH-6)", () => {
  const now = new Date("2026-11-21T10:00:00Z");
  it("lasts 7 days on a remembered device", () => {
    expect(sessionExpiry(true, now)).toEqual(new Date("2026-11-28T10:00:00Z"));
  });
  it("lasts 12 hours otherwise", () => {
    expect(sessionExpiry(false, now)).toEqual(new Date("2026-11-21T22:00:00Z"));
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
