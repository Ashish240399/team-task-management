"use client";
import { RefreshCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md items-center justify-center p-6">
      <div className="glass flex w-full flex-col items-center gap-3 rounded-2xl border border-(--glass-edge) px-8 py-10 text-center">
        <TriangleAlert className="size-10 text-warning" />
        <h1 className="text-xl font-semibold">This page couldn’t load</h1>
        <p className="text-sm text-muted-foreground">Usually a brief connection problem with the database. Try again in a moment — if it keeps happening, ask the admin to check the server settings.</p>
        <Button onClick={reset}><RefreshCw />Try again</Button>
      </div>
    </div>
  );
}
