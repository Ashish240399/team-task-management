"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Progress } from "@/components/ui/progress";
import { useWork } from "@/components/work/work-provider";
import { useElapsed } from "@/components/work/timer-bar";
import { formatDuration } from "@/lib/domain/time";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";

type CurrentTask = { itemId: string; title: string; kind: string; startedAt: string };

type Person = {
  id: string;
  name: string;
  capacityMin: number;
  todayMin: number;
  state: "working" | "break" | "offline";
  current: CurrentTask[];
};

const STATE = {
  working: { label: "Working", dot: "bg-success" },
  break: { label: "On break", dot: "bg-warning" },
  offline: { label: "Not started", dot: "bg-muted-foreground/40" },
};

export function LiveNow({ people }: { people: Person[] }) {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => { if (document.visibilityState !== "hidden") router.refresh(); };
    const interval = setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    return () => { clearInterval(interval); window.removeEventListener("focus", refresh); };
  }, [router]);
  if (!people.length) return <p className="text-sm text-muted-foreground">Add teammates on the Team page.</p>;
  const order = { working: 0, break: 1, offline: 2 };
  return (
    <ul className="space-y-2">
      {[...people].sort((a, b) => order[a.state] - order[b.state]).map((p) => <PersonRow key={p.id} p={p} />)}
    </ul>
  );
}

function PersonRow({ p }: { p: Person }) {
  const s = STATE[p.state];
  const pct = Math.min(100, Math.round((p.todayMin / p.capacityMin) * 100));
  return (
    <li className="rounded-lg border bg-card p-3">
      <div className="flex items-center gap-3">
        <div className="relative">
          <Avatar className="size-9"><AvatarFallback className="text-xs font-semibold">{initials(p.name)}</AvatarFallback></Avatar>
          <span className={cn("absolute -bottom-0.5 -right-0.5 size-3 rounded-full ring-2 ring-card", s.dot)} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{p.name}</p>
          {p.current.length ? (
            p.current.map((task) => <CurrentTaskButton key={task.itemId} task={task} />)
          ) : (
            <p className="text-xs text-muted-foreground">{p.state === "offline" && p.todayMin > 0 ? "Offline" : s.label}</p>
          )}
        </div>
        <span className="text-sm font-semibold tabular-nums">{formatDuration(p.todayMin)}</span>
      </div>
      <Progress value={pct} className="mt-2 h-1" />
    </li>
  );
}

function CurrentTaskButton({ task }: { task: CurrentTask }) {
  const { openItem } = useWork();
  const live = useElapsed(task.startedAt);
  return (
    <button className="block max-w-full truncate text-xs text-primary hover:underline" onClick={() => openItem(task.itemId)}>
      {task.kind === "qa" ? "Testing" : "On"} {task.title} · {formatDuration(live / 60000)}
    </button>
  );
}
