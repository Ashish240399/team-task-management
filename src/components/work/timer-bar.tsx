"use client";
import { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatElapsed } from "@/lib/format";
import type { RunningTimers } from "@/server/queries";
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

/** TMR-7: running timers stay visible, floating just above the phone dock. */
export function TimerBar() {
  const { running } = useWork();
  if (!running.length) return null;
  return (
    <section
      aria-label="Running timers"
      data-slot="timer-bar"
      className={cn(
        "fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-40 max-h-[min(8rem,28dvh)] overflow-y-auto overscroll-contain rounded-2xl bg-primary/90 text-primary-foreground shadow-lg backdrop-blur-xl backdrop-saturate-150",
        "md:sticky md:inset-x-0 md:bottom-auto md:top-16 md:z-20 md:max-h-[min(12rem,32dvh)] md:rounded-none md:border-b md:shadow-none",
      )}
    >
      <div className="mx-auto max-w-6xl divide-y divide-primary-foreground/20">
        {running.map((timer) => <TimerRow key={timer.itemId} timer={timer} />)}
      </div>
    </section>
  );
}

function TimerRow({ timer }: { timer: RunningTimers[number] }) {
  const work = useWork();
  const elapsed = useElapsed(timer.startedAt, timer.accumulatedMs);
  const title = timer.title || "Task";
  return (
    <section aria-label={title} className="flex items-center gap-2 px-3 py-2 sm:gap-3 sm:px-4">
      <span className="relative hidden size-2.5 shrink-0 sm:flex" aria-hidden>
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary-foreground/70" />
        <span className="relative inline-flex size-2.5 rounded-full bg-primary-foreground" />
      </span>
      <button className="min-w-0 flex-1 text-left" onClick={() => work.openItem(timer.itemId)}>
        <span className="block truncate text-sm font-medium">{title}</span>
        <span className="block truncate text-xs opacity-80">{KIND[timer.kind]} · {timer.projectCode}</span>
      </button>
      <span role="timer" className="font-mono text-base font-semibold tabular-nums sm:text-lg">{formatElapsed(elapsed)}</span>
      <PauseButton itemId={timer.itemId} variant="secondary" className="h-9 bg-primary-foreground/15 text-primary-foreground hover:bg-primary-foreground/25" />
      {timer.kind !== "qa" && (
        <Button variant="secondary" className="h-9 bg-primary-foreground/15 text-primary-foreground hover:bg-primary-foreground/25 max-sm:px-2" onClick={() => work.complete(timer.itemId)} disabled={work.pending} loading={work.isBusy(`complete:${timer.itemId}`)}>
          <CheckCircle2 /><span className="max-sm:sr-only">Complete</span>
        </Button>
      )}
    </section>
  );
}
