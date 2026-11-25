"use client";
import { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatElapsed } from "@/lib/format";
import { useWork } from "./work-provider";
import { PauseButton } from "./item-actions";
import { cn } from "@/lib/utils";

export function useElapsed(startedAt: string | null | undefined, accumulatedMs = 0) {
  // The first render must match SSR even when hydration happens several seconds later.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!startedAt) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [startedAt]);
  return startedAt ? accumulatedMs + Math.max(0, (now ?? new Date(startedAt).getTime()) - new Date(startedAt).getTime()) : 0;
}

const KIND = { dev: "Working", rework: "Rework", qa: "Testing" } as const;

/** TMR-7: always-visible running timer; sticky above the tab bar on mobile. */
export function TimerBar() {
  const w = useWork();
  const r = w.running;
  const elapsed = useElapsed(r?.startedAt, r?.accumulatedMs ?? 0);
  if (!r) return null;
  return (
    <div
      role="status"
      aria-label="Running timer"
      className={cn(
        "fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-40 border-t bg-primary text-primary-foreground shadow-lg",
        "md:sticky md:bottom-auto md:top-0 md:border-t-0 md:border-b md:shadow-none",
      )}
    >
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2">
        <span className="relative flex size-2.5 shrink-0">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary-foreground/70" />
          <span className="relative inline-flex size-2.5 rounded-full bg-primary-foreground" />
        </span>
        <button className="min-w-0 flex-1 text-left" onClick={() => w.openItem(r.itemId)}>
          <span className="block truncate text-sm font-medium">{r.title}</span>
          <span className="block text-xs opacity-80">{KIND[r.kind]} · {r.projectCode}</span>
        </button>
        <span className="font-mono text-lg font-semibold tabular-nums">{formatElapsed(elapsed)}</span>
        <PauseButton variant="secondary" className="h-9" />
        {r.kind !== "qa" && (
          <Button variant="secondary" className="hidden h-9 sm:inline-flex" onClick={() => w.complete(r.itemId)} disabled={w.pending} loading={w.isBusy(`complete:${r.itemId}`)}>
            <CheckCircle2 />Complete
          </Button>
        )}
      </div>
    </div>
  );
}
