"use server";
import { redirect } from "next/navigation";
import { login, logout } from "@/server/auth";
import { run } from "@/server/action";

export async function loginAction(input: { username: string; password: string; remember: boolean }) {
  const r = await run(() => login(input.username, input.password, input.remember));
  if (!r.ok) return r;
  redirect("/");
}

export async function logoutAction() {
  await logout();
  redirect("/login");
}
