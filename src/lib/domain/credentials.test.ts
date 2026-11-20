import { describe, it, expect } from "vitest";
import { randomBytes } from "node:crypto";
import { generatePassword, encryptSecret, decryptSecret, READABLE_ALPHABET } from "./credentials";

const key = randomBytes(32).toString("base64");

describe("generatePassword", () => {
  it("returns 12 characters by default", () => {
    expect(generatePassword()).toHaveLength(12);
  });

  it("uses only readable characters (no 0/O, 1/l/I)", () => {
    const pw = generatePassword(200);
    for (const ch of pw) expect(READABLE_ALPHABET).toContain(ch);
    expect(READABLE_ALPHABET).not.toMatch(/[0O1lI]/);
  });

  it("produces different passwords each time", () => {
    expect(generatePassword()).not.toBe(generatePassword());
  });
});

describe("encryptSecret / decryptSecret (AES-256-GCM)", () => {
  it("round-trips a password", () => {
    const enc = encryptSecret("s3cret-Pass", key);
    expect(enc).not.toContain("s3cret-Pass");
    expect(decryptSecret(enc, key)).toBe("s3cret-Pass");
  });

  it("uses a random IV so the same input encrypts differently", () => {
    expect(encryptSecret("same", key)).not.toBe(encryptSecret("same", key));
  });

  it("fails to decrypt with the wrong key", () => {
    const enc = encryptSecret("hello", key);
    expect(() => decryptSecret(enc, randomBytes(32).toString("base64"))).toThrow();
  });

  it("fails to decrypt tampered ciphertext", () => {
    const enc = encryptSecret("hello", key);
    const [iv, tag, data] = enc.split(".");
    const flipped = Buffer.from(data, "base64");
    flipped[0] ^= 1;
    expect(() => decryptSecret([iv, tag, flipped.toString("base64")].join("."), key)).toThrow();
  });

  it("rejects a key that is not 32 bytes", () => {
    expect(() => encryptSecret("x", Buffer.alloc(16).toString("base64"))).toThrow(/32 bytes/);
  });
});
