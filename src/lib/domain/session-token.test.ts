// @vitest-environment node
import { expect, it } from "vitest";
import { createSessionToken, verifySessionToken } from "./session-token";

const secret = "unit-test-session-secret-".repeat(3);
const nonce = "a".repeat(43);
const expiresAt = new Date("2026-11-26T01:30:00Z");
const now = new Date("2026-11-25T08:00:00Z");

it("authenticates a per-login token until its signed next7am expiry", async () => {
  const token = await createSessionToken(nonce, expiresAt, secret);
  expect(await verifySessionToken(token, secret, now)).toEqual({ expiresAt: expiresAt.getTime() });
  expect(await createSessionToken("b".repeat(43), expiresAt, secret)).not.toBe(token);
  expect(token).not.toContain(secret);
});
it("rejects tampered nonce, expiry, signature and token version", async () => {
  const token = await createSessionToken(nonce, expiresAt, secret);
  const parts = token.split(".");
  for (const [index, value] of [[0, "v1"], [1, String(expiresAt.getTime() + 86_400_000)], [2, "b".repeat(43)], [3, "c".repeat(43)]] as const) {
    const changed = [...parts]; changed[index] = value;
    expect(await verifySessionToken(changed.join("."), secret, now)).toBeNull();
  }
});
it("rejects expired tokens at exactly7am and never extends them", async () => {
  const token = await createSessionToken(nonce, expiresAt, secret);
  expect(await verifySessionToken(token, secret, new Date("2026-11-26T01:29:59.999Z"))).toBeTruthy();
  expect(await verifySessionToken(token, secret, expiresAt)).toBeNull();
  expect(await verifySessionToken(token, secret, new Date("2026-11-26T01:30:00.001Z"))).toBeNull();
});
it("rejects a valid signature using the wrong key or extending beyond the next cutoff", async () => {
  const token = await createSessionToken(nonce, expiresAt, secret);
  expect(await verifySessionToken(token, "different-test-secret-".repeat(3), now)).toBeNull();
  const tooLong = await createSessionToken(nonce, new Date("2026-11-27T01:30:00Z"), secret);
  expect(await verifySessionToken(tooLong, secret, now)).toBeNull();
});
it.each(["", "a".repeat(43), "v2.invalid", "v2.1.a.b", "v2.999999999999999999999.a.b"])("rejects legacy or malformed token %s", async token => {
  expect(await verifySessionToken(token, secret, now)).toBeNull();
});
it("fails closed when a signing secret is missing", async () => {
  const token = await createSessionToken(nonce, expiresAt, secret);
  expect(await verifySessionToken(token, "", now)).toBeNull();
  await expect(createSessionToken(nonce, expiresAt, "")).rejects.toThrow();
});
