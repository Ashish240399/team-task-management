"use client";
import { Bug, CheckCheck, CheckCircle2, CirclePause, Hand, Play, RotateCcw, TestTube2, ChevronDown } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { availableActions, type ItemActionKind } from "./item-actions-logic";
import { useWork } from "./work-provider";
import { PAUSE_REASONS } from "@/lib/domain/timer";
import type { Status } from "@/lib/domain/workflow";
import { cn } from "@/lib/utils";

type Props = {
  item: { id: string; title: string; status: Status; assigneeId?: string | null; hasSubtasks?: boolean; isProposed?: boolean; executionBlockedReason?: string | null };
  can: { work: boolean; qa: boolean; recordQa: boolean; raise?: boolean };
  /** Issue counts decide between QA's Done and Send back to developer. */
  issues?: { unresolved: number; awaitingRetest: number };
  size?: "sm" | "lg";
  className?: string;
};

export function ItemActions({ item, can, issues, size = "sm", className }: Props) {
  const w = useWork();
  const runningHere = w.running.some((timer) => timer.itemId === item.id);
  const acts = availableActions(item, can, runningHere, issues);
  if (!acts.length) return null;
  const big = size === "lg";
  const h = big ? "h-10 px-4" : "h-8";

  const btn = (a: ItemActionKind, primary: boolean) => {
    const variant = primary ? "default" : "outline";
    const key = { start: `start:${item.id}`, resume: `start:${item.id}`, resumeQa: `start:${item.id}`, startRework: `start:${item.id}`, startQa: `qa:${item.id}`, pause: `pause:${item.id}`, partial: `partial:${item.id}`, complete: `complete:${item.id}`, raiseDependency: `dep:${item.id}`, logIssue: `log:${item.id}`, qaDone: `finish:${item.id}`, sendBack: `finish:${item.id}` }[a];
    const loading = w.isBusy(key);
    const blocked = !!item.executionBlockedReason && !["pause", "raiseDependency", "logIssue"].includes(a);
    const common = { disabled: (w.pending && !loading) || blocked, loading, title: blocked ? item.executionBlockedReason! : undefined, className: cn(h, big && "flex-1 sm:flex-none") };
    switch (a) {
      case "start":
        return <Button key={a} variant={variant} {...common} onClick={() => w.start(item.id)}><Play />{item.assigneeId === null ? "Take & start" : "Start"}</Button>;
      case "resume":
        return <Button key={a} variant={variant} {...common} onClick={() => w.start(item.id)}><Play />Resume</Button>;
      case "resumeQa":
        return <Button key={a} variant={variant} {...common} onClick={() => w.start(item.id)}><Play />Resume QA</Button>;
      case "startRework":
        return <Button key={a} variant={variant} {...common} onClick={() => w.start(item.id)}><RotateCcw />Start rework</Button>;
      case "startQa":
        return <Button key={a} variant={variant} {...common} onClick={() => w.startQa(item.id)}><TestTube2 />Start QA</Button>;
      case "pause":
        return <PauseButton key={a} itemId={item.id} className={common.className} variant={variant} />;
      case "partial":
        return <Button key={a} variant="outline" {...common} onClick={() => w.partial(item.id)}>Mark partial</Button>;
      case "complete":
        return <Button key={a} variant={variant} {...common} onClick={() => w.complete(item.id)}><CheckCircle2 />Mark complete</Button>;
      case "raiseDependency":
        return <Button key={a} variant="ghost" {...common} onClick={() => w.raiseDependency(item.id)}><Hand />Need something</Button>;
      case "logIssue":
        return <Button key={a} variant={variant} {...common} onClick={() => w.logIssue(item.id)}><Bug />Log issue</Button>;
      case "qaDone":
        return <Button key={a} variant="outline" {...common} className={cn(common.className, "border-success/50 text-success hover:bg-success/10")} onClick={() => w.finishTesting(item.id)}><CheckCheck />Done</Button>;
      case "sendBack":
        return <Button key={a} variant="outline" {...common} onClick={() => w.finishTesting(item.id)}><RotateCcw />Send back to developer</Button>;
    }
  };

  return <div className={cn("flex flex-wrap items-center gap-2", className)}>{acts.map((a, i) => btn(a, i === 0))}{item.executionBlockedReason && <p className="w-full text-xs text-muted-foreground" role="status">{item.executionBlockedReason}</p>}</div>;
}

/** TMR-2: pause with an optional one-tap reason. */
export function PauseButton({ itemId, className, variant = "default" }: { itemId: string; className?: string; variant?: "default" | "outline" | "secondary" }) {
  const w = useWork();
  const loading = w.isBusy(`pause:${itemId}`);
  // BUG-55: "Other" asks for a short note so the break means something in reports.
  const [other, setOther] = useState(false);
  const [note, setNote] = useState("");
  return (
    <>
    <Dialog open={other} onOpenChange={setOther}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Pause — other reason</DialogTitle>
          <DialogDescription>A few words, so the break makes sense in the daily report.</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); if (!note.trim()) return; setOther(false); w.pause(`Other: ${note.trim().slice(0, 80)}`, itemId); }} className="space-y-3">
          <Input autoFocus aria-label="Reason for pausing" maxLength={80} placeholder="e.g. Doctor's appointment" value={note} onChange={(e) => setNote(e.target.value)} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOther(false)}>Cancel</Button>
            <Button type="submit" disabled={!note.trim()}>Pause</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant={variant} className={className} disabled={w.pending && !loading} loading={loading}>
          <CirclePause />Pause<ChevronDown className="opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuLabel>Why are you pausing?</DropdownMenuLabel>
        {PAUSE_REASONS.map((r) => (
          <DropdownMenuItem key={r} className="py-2" onSelect={() => (r === "Other" ? (setNote(""), setOther(true)) : w.pause(r, itemId))}>{r === "Other" ? "Other…" : r}</DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="py-2 text-muted-foreground" onSelect={() => w.pause(undefined, itemId)}>Just pause</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    </>
  );
}
