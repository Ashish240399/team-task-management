"use client";
import { CheckCircle2, CirclePause, Hand, Play, RotateCcw, ThumbsDown, ThumbsUp, TestTube2, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { availableActions, type ItemActionKind } from "./item-actions-logic";
import { useWork } from "./work-provider";
import { PAUSE_REASONS } from "@/lib/domain/timer";
import type { Status } from "@/lib/domain/workflow";
import { cn } from "@/lib/utils";

type Props = {
  item: { id: string; title: string; status: Status; hasSubtasks?: boolean; isProposed?: boolean };
  can: { work: boolean; qa: boolean; recordQa: boolean };
  size?: "sm" | "lg";
  className?: string;
};

export function ItemActions({ item, can, size = "sm", className }: Props) {
  const w = useWork();
  const runningHere = w.running?.itemId === item.id;
  const acts = availableActions(item, can, runningHere);
  if (!acts.length) return null;
  const big = size === "lg";
  const h = big ? "h-10 px-4" : "h-8";

  const btn = (a: ItemActionKind, primary: boolean) => {
    const variant = primary ? "default" : "outline";
    const key = { start: `start:${item.id}`, resume: `start:${item.id}`, resumeQa: `start:${item.id}`, startRework: `start:${item.id}`, startQa: `qa:${item.id}`, pause: "pause", complete: `complete:${item.id}`, raiseDependency: `dep:${item.id}`, pass: `pass:${item.id}`, fail: `fail:${item.id}` }[a];
    const loading = w.isBusy(key);
    const common = { disabled: w.pending && !loading, loading, className: cn(h, big && "flex-1 sm:flex-none") };
    switch (a) {
      case "start":
        return <Button key={a} variant={variant} {...common} onClick={() => w.start(item.id)}><Play />Start</Button>;
      case "resume":
        return <Button key={a} variant={variant} {...common} onClick={() => w.start(item.id)}><Play />Resume</Button>;
      case "resumeQa":
        return <Button key={a} variant={variant} {...common} onClick={() => w.start(item.id)}><Play />Resume QA</Button>;
      case "startRework":
        return <Button key={a} variant={variant} {...common} onClick={() => w.start(item.id)}><RotateCcw />Start rework</Button>;
      case "startQa":
        return <Button key={a} variant={variant} {...common} onClick={() => w.startQa(item.id)}><TestTube2 />Start QA</Button>;
      case "pause":
        return <PauseButton key={a} className={common.className} variant={variant} />;
      case "complete":
        return <Button key={a} variant={variant} {...common} onClick={() => w.complete(item.id)}><CheckCircle2 />Mark complete</Button>;
      case "raiseDependency":
        return <Button key={a} variant="ghost" {...common} onClick={() => w.raiseDependency(item.id)}><Hand />Need something</Button>;
      case "pass":
        return <Button key={a} {...common} className={cn(common.className, "bg-success text-success-foreground hover:bg-success/90")} onClick={() => w.pass(item.id)}><ThumbsUp />Pass</Button>;
      case "fail":
        return <Button key={a} variant="destructive" {...common} onClick={() => w.fail(item.id, item.title)}><ThumbsDown />Fail</Button>;
    }
  };

  return <div className={cn("flex flex-wrap items-center gap-2", className)}>{acts.map((a, i) => btn(a, i === 0))}</div>;
}

/** TMR-2: pause with an optional one-tap reason. */
export function PauseButton({ className, variant = "default" }: { className?: string; variant?: "default" | "outline" | "secondary" }) {
  const w = useWork();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant={variant} className={className} disabled={w.pending && !w.isBusy("pause")} loading={w.isBusy("pause")}>
          <CirclePause />Pause<ChevronDown className="opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuLabel>Why are you pausing?</DropdownMenuLabel>
        {PAUSE_REASONS.map((r) => (
          <DropdownMenuItem key={r} className="py-2" onSelect={() => w.pause(r)}>{r}</DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="py-2 text-muted-foreground" onSelect={() => w.pause()}>Just pause</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
