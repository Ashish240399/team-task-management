import "server-only";
import { cookies } from "next/headers";
import { adminActor } from "@/server/auth";
import { Session, User } from "@/server/models";
import { SESSION_COOKIE, hashToken } from "@/lib/domain/session";
import { AssistantError } from "./policy";
import type { AssistantIdentity } from "./store";

export async function assistantIdentity(): Promise<AssistantIdentity> {
  const user = await adminActor();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) throw new AssistantError("Your session has ended. Please sign in again.", 401);
  const identity = { userId: user.id, sessionHash: hashToken(token) };
  await verifyAssistantIdentity(identity);
  return identity;
}

export async function verifyAssistantIdentity(identity: AssistantIdentity) {
  const user = await adminActor();
  if (user.id !== identity.userId) throw new AssistantError("Your session has changed. Refresh and try again.", 401);
  // adminActor is cached per React request. Check mutable authorization again after every provider/tool wait.
  const [session, activeAdmin] = await Promise.all([
    Session.exists({ tokenHash: identity.sessionHash, userId: identity.userId, expiresAt: { $gt: new Date() } }),
    User.exists({ _id: identity.userId, isActive: true, roles: "admin" }),
  ]);
  if (!session || !activeAdmin) throw new AssistantError("Your Admin session has ended. Please sign in again.", 401);
  return user;
}
