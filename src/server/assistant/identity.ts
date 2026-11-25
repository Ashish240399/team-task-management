import "server-only";
import { cookies } from "next/headers";
import { getCurrentUser } from "@/server/auth";
import { SESSION_POLICY_VERSION } from "@/lib/domain/session-policy";
import { Session, User } from "@/server/models";
import { SESSION_COOKIE, hashToken } from "@/lib/domain/session";
import { AssistantError } from "./policy";
import type { AssistantIdentity } from "./store";

async function currentAdmin() {
  const user = await getCurrentUser();
  if (!user) throw new AssistantError("Your session has ended. Please sign in again.", 401);
  if (!user.isAdmin) throw new AssistantError("Only the admin can do that.", 403);
  return user;
}

export async function assistantIdentity(): Promise<AssistantIdentity> {
  const user = await currentAdmin();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) throw new AssistantError("Your session has ended. Please sign in again.", 401);
  const identity = { userId: user.id, sessionHash: hashToken(token) };
  await verifyAssistantIdentity(identity);
  return identity;
}

export async function verifyAssistantIdentity(identity: AssistantIdentity) {
  const user = await currentAdmin();
  if (user.id !== identity.userId) throw new AssistantError("Your session has changed. Refresh and try again.", 401);
  // adminActor is cached per React request. Check mutable authorization again after every provider/tool wait.
  const session = await Session.exists({ tokenHash: identity.sessionHash, userId: identity.userId, authVersion: SESSION_POLICY_VERSION, expiresAt: { $gt: new Date() } });
  const activeAdmin = await User.exists({ _id: identity.userId, isActive: true, roles: "admin" });
  if (!session || !activeAdmin) throw new AssistantError("Your Admin session has ended. Please sign in again.", 401);
  return user;
}
