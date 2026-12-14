import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <div className="glass flex w-full max-w-sm flex-col items-center gap-3 rounded-2xl border border-(--glass-edge) px-8 py-10 text-center">
        <p className="font-display text-7xl leading-none text-pop">404</p>
        <h1 className="text-lg font-medium">We couldn’t find that page</h1>
        <p className="text-sm text-muted-foreground">It may have been removed, or you may not have access to it.</p>
        <Button asChild><Link href="/">Go home</Link></Button>
      </div>
    </main>
  );
}
