import "server-only";
import { ZodError } from "zod";
import { UserError, logout } from "./auth";
import { redirect } from "next/navigation";
import { DB_UNREACHABLE_MESSAGE, isDbUnreachable } from "@/lib/errors";

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

/** Wrap a server action so the UI always gets a friendly message instead of a crash. */
export async function run<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    if (e instanceof UserError && "code" in e && e.code === "SESSION_EXPIRED") {
      await logout();
      redirect("/login");
    }
    if (e instanceof UserError) return { ok: false, error: e.message };
    if (e instanceof ZodError) return { ok: false, error: e.issues[0]?.message ?? "Please check the form." };
    if (e && typeof e === "object" && "digest" in e) throw e; // let Next.js redirects through
    console.error(e);
    if (isDbUnreachable(e)) return { ok: false, error: DB_UNREACHABLE_MESSAGE };
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}
