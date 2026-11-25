import { sessionExpiry } from "./session-policy";

const encoder = new TextEncoder();
const signingKeys = new Map<string, Promise<CryptoKey>>();
const hmac = { name: "HMAC", hash: "SHA-256" };
const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const decode = (value: string) => Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4)), char => char.charCodeAt(0));

function signingKey(secret: string): Promise<CryptoKey> {
  let key = signingKeys.get(secret);
  if (!key) {
    key = (async () => {
      const root = await crypto.subtle.importKey("raw", encoder.encode(secret), hmac, false, ["sign"]);
      const derived = await crypto.subtle.sign("HMAC", root, encoder.encode("teamtrack:session-signing:v2"));
      return crypto.subtle.importKey("raw", derived, hmac, false, ["sign", "verify"]);
    })();
    signingKeys.set(secret, key);
  }
  return key;
}

/** Server-only caller supplies its secret; this module is also Edge compatible. */
export async function createSessionToken(nonce: string, expiresAt: Date, secret: string): Promise<string> {
  if (secret.length < 32 || !/^[A-Za-z0-9_-]{43}$/.test(nonce) || !Number.isFinite(expiresAt.getTime())) throw new Error("Session signing is not configured correctly.");
  const payload = `v2.${expiresAt.getTime()}.${nonce}`;
  const signature = await crypto.subtle.sign("HMAC", await signingKey(secret), encoder.encode(payload));
  return `${payload}.${encode(new Uint8Array(signature))}`;
}

export async function verifySessionToken(token: string, secret: string, now = new Date()): Promise<{ expiresAt: number } | null> {
  if (secret.length < 32) return null;
  const match = /^v2\.(\d{13})\.([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!match) return null;
  const expiresAt = Number(match[1]);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= now.getTime() || expiresAt !== sessionExpiry(false, now).getTime()) return null;
  try {
    const valid = await crypto.subtle.verify("HMAC", await signingKey(secret), decode(match[3]), encoder.encode(`v2.${match[1]}.${match[2]}`));
    return valid ? { expiresAt } : null;
  } catch { return null; }
}
