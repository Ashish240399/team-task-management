import { redirect } from "next/navigation";
import { Timer } from "lucide-react";
import { getCurrentUser } from "@/server/auth";
import { LoginForm } from "./login-form";
import { safeNext } from "@/lib/safe-next";
import { WarpedGrid } from "@/components/motion/warped-grid";
import { ScrambleText } from "@/components/motion/scramble-text";
import { BrandReel } from "@/components/brand/brand-reel";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (await getCurrentUser().catch(() => null)) redirect(next);
  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-x-clip px-4 py-10 sm:px-8">
      <WarpedGrid />
      <div className="relative grid w-full max-w-5xl items-center gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,24rem)] lg:gap-16">
        <div className="mx-auto w-full max-w-sm space-y-5 text-center lg:mx-0 lg:max-w-none lg:space-y-7 lg:text-left">
          <p className="flex items-center justify-center gap-2.5 font-display text-2xl leading-none lg:justify-start">
            <span className="flex size-9 items-center justify-center rounded-xl bg-pop text-pop-foreground shadow-[0_8px_22px_-8px_var(--pop)]"><Timer className="size-5" /></span>
            TeamTrack
          </p>
          <h1 className="font-display text-[clamp(2.5rem,6.2vw,4.5rem)] leading-[0.98] tracking-[-0.01em] text-balance">
            <ScrambleText text="Every hour of the sprint, accounted for." accent={["accounted", "for."]} />
          </h1>
          <p className="mx-auto max-w-md text-sm text-muted-foreground lg:mx-0 lg:text-base">Sign in with the username and password your team lead gave you.</p>
          <BrandReel className="hidden max-w-md lg:block" />
        </div>
        <div className="mx-auto w-full max-w-sm"><LoginForm next={next} /></div>
      </div>
    </main>
  );
}
