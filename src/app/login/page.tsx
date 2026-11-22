import { redirect } from "next/navigation";
import { Timer } from "lucide-react";
import { getCurrentUser } from "@/server/auth";
import { LoginForm } from "./login-form";
import { safeNext } from "@/lib/safe-next";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (await getCurrentUser().catch(() => null)) redirect(next);
  return (
    <main className="flex min-h-dvh items-center justify-center bg-gradient-to-b from-primary/10 via-background to-background p-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="space-y-2 text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-primary/30"><Timer className="size-6" /></span>
          <h1 className="text-2xl font-semibold tracking-tight">Welcome to TeamTrack</h1>
          <p className="text-sm text-muted-foreground">Sign in with the username and password your team lead gave you.</p>
        </div>
        <LoginForm next={next} />
      </div>
    </main>
  );
}
