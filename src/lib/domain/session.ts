import { createHash, randomBytes } from "node:crypto";

export { SESSION_COOKIE } from "./session-cookie";
export { sessionExpiry, SESSION_POLICY_VERSION } from "./session-policy";

export const newSessionToken = () => randomBytes(32).toString("base64url");
export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
