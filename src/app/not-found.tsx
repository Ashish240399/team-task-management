import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="text-5xl font-semibold text-primary">404</p>
      <h1 className="text-lg font-medium">We couldn’t find that page</h1>
      <p className="text-sm text-muted-foreground">It may have been removed, or you may not have access to it.</p>
      <Button asChild><Link href="/">Go home</Link></Button>
    </main>
  );
}
