import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import type { Types } from "mongoose";
import { connectDb } from "./db";
import { Session, User } from "./models";
import { SESSION_COOKIE, hashToken, newSessionToken, sessionExpiry } from "@/lib/domain/session";
import { isLocked, recordFailedLogin } from "@/lib/domain/lockout";
import { isAdmin, isQa, isReadOnly, canViewAll } from "@/lib/domain/permissions";
import { shouldBootstrapAdmin } from "@/lib/domain/seed";
import { encryptSecret } from "@/lib/domain/credentials";
import { createSessionToken, verifySessionToken } from "@/lib/domain/session-token";
import { SESSION_POLICY_VERSION } from "@/lib/domain/session-policy";

export type CurrentUser = {
  id: string;
  name: string;
  username: string;
  roles: string[];
  isAdmin: boolean;
  isQa: boolean;
  capacityHoursPerDay: number;
  sessionExpiresAt?: number;
};

export class UserError extends Error {}

export async function login(username: string, password: string, remember: boolean) {
  await connectDb();
  await bootstrapAdmin(username);
  const user = await User.findOne({ username: username.trim().toLowerCase() });
  const now = new Date();
  const generic = "Wrong username or password.";
  if (!user) throw new UserError(generic);
  if (!user.isActive) throw new UserError("This account is deactivated. Contact your team lead.");
  if (isLocked(user, now)) {
    const mins = Math.ceil((user.lockedUntil!.getTime() - now.getTime()) / 60000);
    throw new UserError(`Too many wrong passwords. Try again in ${mins} minute${mins === 1 ? "" : "s"}.`);
  }
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    const next = recordFailedLogin({ failedLogins: user.failedLogins, lockedUntil: user.lockedUntil ?? null }, now);
    user.failedLogins = next.failedLogins;
    user.lockedUntil = next.lockedUntil;
    await user.save();
    if (next.lockedUntil) throw new UserError("Too many wrong passwords. Your account is locked for 15 minutes.");
    throw new UserError(generic);
  }
  user.failedLogins = 0;
  user.lockedUntil = null;
  await user.save();

  const expiresAt = sessionExpiry(remember, new Date());
  const token = await createSessionToken(newSessionToken(), expiresAt, process.env.SESSION_SIGNING_SECRET || process.env.CREDENTIAL_ENC_KEY || "");
  await Session.create({
    userId: user._id,
    authVersion: SESSION_POLICY_VERSION,
    tokenHash: hashToken(token),
    userAgent: (await headers()).get("user-agent") ?? "",
    expiresAt,
  });
  const jar = await cookies();
  const previous = jar.get(SESSION_COOKIE)?.value;
  if (previous) await Session.deleteOne({ tokenHash: hashToken(previous) });
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
  return user;
}

async function bootstrapAdmin(username: string) {
  if (!shouldBootstrapAdmin({ adminExists: !!(await User.exists({ roles: "admin" })), username, env: { SEED_ADMIN_USERNAME: process.env.SEED_ADMIN_USERNAME, SEED_ADMIN_PASSWORD: process.env.SEED_ADMIN_PASSWORD } })) return;
  const password = process.env.SEED_ADMIN_PASSWORD!;
  await User.create({
    name: process.env.SEED_ADMIN_NAME || "Team Lead",
    username: process.env.SEED_ADMIN_USERNAME!.trim().toLowerCase(),
    roles: ["admin"],
    passwordHash: await bcrypt.hash(password, 12),
    passwordEnc: encryptSecret(password, process.env.CREDENTIAL_ENC_KEY!),
  });
}

export async function logout() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await connectDb();
    await Session.deleteOne({ tokenHash: hashToken(token) });
  }
  jar.delete(SESSION_COOKIE);
}

/** The signed-in user, or null. Cached per request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const verified = await verifySessionToken(token, process.env.SESSION_SIGNING_SECRET || process.env.CREDENTIAL_ENC_KEY || "");
  if (!verified) return null;
  await connectDb();
  // Perf: session and user in one round trip (this runs on every page and action).
  const [row] = await Session.aggregate<{ user: { _id: Types.ObjectId; name: string; username: string; roles?: string[]; isActive: boolean; capacityHoursPerDay?: number } | undefined }>([
    { $match: { tokenHash: hashToken(token), authVersion: SESSION_POLICY_VERSION, expiresAt: { $gt: new Date() } } },
    { $limit: 1 },
    { $lookup: { from: User.collection.name, localField: "userId", foreignField: "_id", as: "user", pipeline: [{ $project: { name: 1, username: 1, roles: 1, isActive: 1, capacityHoursPerDay: 1 } }] } },
    { $project: { user: { $first: "$user" } } },
  ]);
  const u = row?.user;
  if (!u || !u.isActive) return null;
  const roles = u.roles ?? [];
  const actor = { id: u._id.toString(), roles };
  return {
    id: actor.id,
    name: u.name,
    username: u.username,
    roles,
    isAdmin: isAdmin(actor),
    isQa: isQa(actor),
    capacityHoursPerDay: u.capacityHoursPerDay ?? 8,
    sessionExpiresAt: verified.expiresAt,
  };
});

/** For pages: redirect to /login when signed out. */
export async function requireUser() {
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  return u;
}

export async function requireAdminPage() {
  const u = await requireUser();
  if (!u.isAdmin) redirect("/");
  return u;
}

/** Business views are available globally to the admin and read-only Product Manager. */
export async function requireBusinessPage() {
  const u = await requireUser();
  if (!canViewAll(u)) redirect("/");
  return u;
}

/** For server actions: throw instead of redirecting. */
export async function actor(options?: { allowReadOnly?: boolean }) {
  const u = await getCurrentUser();
  if (!u) throw Object.assign(new UserError("Your session has ended. Please sign in again."), { code: "SESSION_EXPIRED" });
  if (isReadOnly(u) && !options?.allowReadOnly) throw new UserError("This account is read-only. Product Managers can view information but cannot make changes.");
  return u;
}

export async function adminActor() {
  const u = await actor();
  if (!u.isAdmin) throw new UserError("Only the admin can do that.");
  return u;
}
