"use server";
import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { SESSION_COOKIE, hashToken } from "@/lib/domain/session";
import { withMutationTransaction } from "@/server/planning-transaction";
import { connectDb } from "@/server/db";
import { adminActor, UserError } from "@/server/auth";
import { run } from "@/server/action";
import { audit } from "@/server/audit";
import { env } from "@/server/env";
import { Session, User } from "@/server/models";
import { getSettings } from "@/server/work";
import { decryptSecret, encryptSecret, generatePassword } from "@/lib/domain/credentials";
import { userSchema, userUpdateSchema, ownCredentialsSchema } from "@/lib/validation";
import type { z } from "zod";

const refresh = () => revalidatePath("/users");

async function secrets(password: string) {
  return { passwordHash: await bcrypt.hash(password, 12), passwordEnc: encryptSecret(password, env.encKey) };
}

export async function generatePasswordAction() {
  return run(async () => {
    await adminActor();
    return generatePassword();
  });
}

export async function createUserAction(input: z.input<typeof userSchema>) {
  return run(async () => {
    await connectDb();
    const admin = await adminActor();
    const v = userSchema.parse(input);
    if (await User.exists({ username: v.username })) throw new UserError(`The username "${v.username}" is taken.`);
    const { password, ...rest } = v;
    const { defaultWorkDays } = await getSettings();
    const u = await User.create({ ...rest, workDays: defaultWorkDays, ...(await secrets(password)) });
    await audit(admin.id, "user", u.id, "create", null, rest);
    refresh();
  });
}

export async function updateUserAction(id: string, input: z.input<typeof userUpdateSchema>) {
  return run(async () => {
    await connectDb();
    const admin = await adminActor();
    const v = userUpdateSchema.parse(input);
    const u = await User.findById(id);
    if (!u) throw new UserError("User not found.");
    if (u.roles.includes("admin")) throw new UserError("Edit the admin account from the seed settings.");
    const before = { name: u.name, roles: u.roles, capacityHoursPerDay: u.capacityHoursPerDay };
    Object.assign(u, v);
    await u.save();
    await audit(admin.id, "user", id, "update", before, v);
    refresh();
  });
}

/** AUTH-4: every reveal is audited. */
export async function revealPasswordAction(id: string) {
  return run(async () => {
    await connectDb();
    const admin = await adminActor();
    const u = await User.findById(id, { passwordEnc: 1, username: 1 }).lean();
    if (!u) throw new UserError("User not found.");
    await audit(admin.id, "credential", id, "reveal", null, { username: u.username });
    return decryptSecret(u.passwordEnc, env.encKey);
  });
}

export async function resetPasswordAction(id: string, password: string) {
  return run(async () => {
    await connectDb();
    const admin = await adminActor();
    if (password.length < 8) throw new UserError("Password must be at least 8 characters.");
    const u = await User.findById(id);
    if (!u) throw new UserError("User not found.");
    Object.assign(u, await secrets(password), { failedLogins: 0, lockedUntil: null });
    await u.save();
    await Session.deleteMany({ userId: u._id });
    await audit(admin.id, "credential", id, "reset");
    refresh();
  });
}

export async function setActiveAction(id: string, isActive: boolean) {
  return run(async () => {
    await connectDb();
    const admin = await adminActor();
    if (id === admin.id) throw new UserError("You can't deactivate yourself.");
    await User.updateOne({ _id: id }, { isActive });
    if (!isActive) await Session.deleteMany({ userId: id });
    await audit(admin.id, "user", id, isActive ? "reactivate" : "deactivate");
    refresh();
  });
}

export async function unlockAction(id: string) {
  return run(async () => {
    await connectDb();
    const admin = await adminActor();
    await User.updateOne({ _id: id }, { failedLogins: 0, lockedUntil: null });
    await audit(admin.id, "user", id, "unlock");
    refresh();
  });
}

export async function forceLogoutAction(id: string) {
  return run(async () => {
    await connectDb();
    const admin = await adminActor();
    const { deletedCount } = await Session.deleteMany({ userId: id });
    await audit(admin.id, "user", id, "force_logout", null, { sessions: deletedCount });
    return deletedCount;
  });
}

/** Permissions matrix: only the admin can change their own username/password. */
export async function changeOwnCredentialsAction(input: { username: string; currentPassword: string; newPassword?: string }) {
  return run(async () => {
    const admin = await adminActor();
    const value = ownCredentialsSchema.parse(input);
    await withMutationTransaction(async () => {
      const u = await User.findById(admin.id);
      if (!u) throw new UserError("Account not found.");
      if (!(await bcrypt.compare(value.currentPassword, u.passwordHash))) throw new UserError("Your current password is wrong.");
      const username = value.username;
      if (username !== u.username && (await User.exists({ username }))) throw new UserError(`The username "${username}" is taken.`);
      const before = { username: u.username };
      u.username = username;
      if (value.newPassword) {
        Object.assign(u, await secrets(value.newPassword));
      }
      await u.save();
      if (value.newPassword) {
        const current = (await cookies()).get(SESSION_COOKIE)?.value;
        await Session.deleteMany({ userId: u._id, ...(current ? { tokenHash: { $ne: hashToken(current) } } : {}) });
      }
      await audit(admin.id, "credential", admin.id, "change_own", before, { username, passwordChanged: !!value.newPassword });
    });
    refresh();
    revalidatePath("/", "layout");
  });
}
