import "server-only";
import { z } from "zod";
import {
  changeOwnCredentialsAction, createUserAction, forceLogoutAction, generatePasswordAction,
  resetPasswordAction, revealPasswordAction, setActiveAction, unlockAction, updateUserAction,
} from "@/app/actions/users";
import { addLeaveAction, deleteLeaveAction, setWorkDaysAction, updateSettingsAction } from "@/app/actions/admin";
import { markReadAction, unreadCountAction } from "@/app/actions/notifications";
import { leaveSchema, settingsSchema, userSchema, userUpdateSchema } from "@/lib/validation";
import { run } from "@/server/action";
import { adminActor, logout } from "@/server/auth";
import { defineOperation, type OperationDefinition } from "./operation-definition";

const id = z.string().regex(/^[a-f\d]{24}$/i, "Choose an existing record");
const empty = z.object({}).strict();
const userTarget = z.object({ userId: id }).strict();
const workDays = settingsSchema.shape.defaultWorkDays;

/** Authenticated application boundaries; secret values only enter secure confirmation. */
export const accessOperations: OperationDefinition[] = [
  defineOperation({
    id: "generatePasswordAction", title: "Generate a password", schema: empty, mode: "secure",
    execute: () => generatePasswordAction(),
  }),
  defineOperation({
    id: "createUserAction", title: "Add a teammate", schema: userSchema.strict(),
    mode: "secure", secretFields: ["password"], execute: input => createUserAction(input),
    resultHref: () => "/users",
  }),
  defineOperation({
    id: "updateUserAction", title: "Edit a teammate", schema: userUpdateSchema.extend({ userId: id }).strict(),
    execute: ({ userId, ...input }) => updateUserAction(userId, input), resultHref: () => "/users",
  }),
  defineOperation({
    id: "revealPasswordAction", title: "Reveal a password securely", schema: userTarget, mode: "secure",
    execute: ({ userId }) => revealPasswordAction(userId),
  }),
  defineOperation({
    id: "resetPasswordAction", title: "Reset a password", schema: userTarget.extend({ password: userSchema.shape.password }).strict(),
    mode: "secure", secretFields: ["password"], execute: ({ userId, password }) => resetPasswordAction(userId, password),
    resultHref: () => "/users",
  }),
  defineOperation({
    id: "setActiveAction", title: "Activate or deactivate a teammate", schema: userTarget.extend({ isActive: z.boolean() }).strict(),
    execute: ({ userId, isActive }) => setActiveAction(userId, isActive), resultHref: () => "/users",
  }),
  defineOperation({
    id: "unlockAction", title: "Unlock a teammate's account", schema: userTarget,
    execute: ({ userId }) => unlockAction(userId), resultHref: () => "/users",
  }),
  defineOperation({
    id: "forceLogoutAction", title: "Sign a teammate out everywhere", schema: userTarget,
    execute: ({ userId }) => forceLogoutAction(userId), resultHref: () => "/users",
  }),
  defineOperation({
    id: "changeOwnCredentialsAction", title: "Change my login credentials",
    schema: z.object({
      username: userSchema.shape.username,
      currentPassword: z.string().min(1, "Enter your current password"),
      newPassword: userSchema.shape.password.optional(),
    }).strict(),
    mode: "secure", secretFields: ["currentPassword", "newPassword"],
    execute: input => changeOwnCredentialsAction(input),
  }),
  defineOperation({
    id: "addLeaveAction", title: "Add leave or a company holiday", schema: leaveSchema.strict(),
    execute: input => addLeaveAction(input),
    resultHref: ({ userId }) => userId ? `/users/${userId}` : "/settings",
  }),
  defineOperation({
    id: "deleteLeaveAction", title: "Remove leave or a company holiday", schema: z.object({ leaveId: id }).strict(),
    execute: ({ leaveId }) => deleteLeaveAction(leaveId), resultHref: () => "/settings",
  }),
  defineOperation({
    id: "updateSettingsAction", title: "Update application settings", schema: settingsSchema.strict(),
    execute: input => updateSettingsAction(input), resultHref: () => "/settings",
  }),
  defineOperation({
    id: "setWorkDaysAction", title: "Set a teammate's working days", schema: userTarget.extend({ workDays }).strict(),
    execute: ({ userId, workDays }) => setWorkDaysAction(userId, workDays), resultHref: ({ userId }) => `/users/${userId}`,
  }),
  defineOperation({
    id: "savePushSubscriptionAction", title: "Enable notifications in this browser", schema: empty,
    mode: "browser", browser: "push",
  }),
  defineOperation({
    id: "deletePushSubscriptionAction", title: "Disable notifications in this browser", schema: empty,
    mode: "browser", browser: "push",
  }),
  defineOperation({
    id: "unreadCountAction", title: "Count my unread notifications", schema: empty, readOnly: true,
    execute: () => unreadCountAction(),
  }),
  defineOperation({
    id: "markReadAction", title: "Mark my notifications read",
    schema: z.object({ notificationIds: z.union([id, z.array(id)]).optional() }).strict(),
    execute: ({ notificationIds }) => markReadAction(notificationIds), resultHref: () => "/notifications",
  }),
  defineOperation({
    id: "logoutAction", title: "Sign out of this session", schema: empty,
    execute: () => run(async () => { await adminActor(); await logout(); }),
  }),
  defineOperation({
    id: "exportData", title: "Download a data backup", schema: empty, mode: "browser", browser: "export",
  }),
];
