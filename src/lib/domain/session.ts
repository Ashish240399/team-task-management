import { createHash, randomBytes } from "node:crypto";

export { SESSION_COOKIE } from "./session-cookie";

export const newSessionToken = () => randomBytes(32).toString("base64url");
export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

/** AUTH-6: 7 days when remembered, else 12 hours. */
export function sessionExpiry(remember: boolean, now = new Date()) {
  return new Date(now.getTime() + (remember ? 7 * 24 : 12) * 3_600_000);
}
