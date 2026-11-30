"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useBusy } from "@/hooks/use-busy";
import { toast } from "sonner";
import { CalendarOff, Trash2, BarChart3, CalendarRange, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { ProjectStatusBadge } from "@/components/badges";
import { Section } from "@/components/pages/section";
import { DateRangePicker } from "@/components/date-range";
import { MetricsGrid } from "./metrics-grid";
import { addLeaveAction, deleteLeaveAction, setWorkDaysAction } from "@/app/actions/admin";
import type { userProfile } from "@/server/insights";
import type { Metrics } from "@/lib/domain/metrics";
import { fmtDate, initials } from "@/lib/format";
import { cn } from "@/lib/utils";

type P = Awaited<ReturnType<typeof userProfile>>;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function ProfileView({ p, metrics, range, isAdmin, readOnly = false }: { readOnly?: boolean; p: P; metrics: Metrics; range: { from: string; to: string; today: string }; isAdmin: boolean }) {
  const u = p.user;
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-4">
        <Avatar className="size-14"><AvatarFallback className="bg-primary/10 text-lg font-semibold text-primary">{initials(u.name)}</AvatarFallback></Avatar>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">{u.name}</h1>
          <p className="text-sm text-muted-foreground">@{u.username} · {u.roles.map((r) => (r === "qa" ? "QA" : r)).join(", ")} · {u.capacityHoursPerDay} h/day {!u.isActive && <Badge variant="destructive" className="ml-1">Deactivated</Badge>}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline"><Link href={`/reports${(isAdmin || readOnly) ? `?user=${u.id}` : ""}`}><BarChart3 />Daily report</Link></Button>
          <Button asChild variant="outline"><Link href={`/reports/timesheet?user=${u.id}&from=${range.from}&to=${range.to}`}><CalendarRange />Timesheet</Link></Button>
        </div>
      </div>

      <Section title="Performance">
        <div className="mb-3"><DateRangePicker from={range.from} to={range.to} today={range.today} /></div>
        <MetricsGrid m={metrics} />
      </Section>

      <div className="grid gap-8 lg:grid-cols-2">
        <Section title="Projects" count={p.projects.length}>
          <Card className="gap-0 divide-y p-0">
            {p.projects.map((x) => (
              <Link key={x.id} href={`/projects/${x.id}`} className="flex items-center justify-between gap-2 px-4 py-3 text-sm hover:bg-muted/50">
                <span><span className="text-xs font-semibold text-muted-foreground">{x.code}</span> {x.name}</span>
                <ProjectStatusBadge status={x.status} />
              </Link>
            ))}
            {!p.projects.length && <p className="p-4 text-sm text-muted-foreground">Not on any project.</p>}
          </Card>
        </Section>

        <Section title="Working days & leave">
          <Card className="gap-4 p-4">
            <WorkDays userId={u.id} initial={u.workDays?.length ? u.workDays : [1, 2, 3, 4, 5]} editable={isAdmin && !readOnly} />
            <LeaveList userId={u.id} leaves={p.leaves} editable={isAdmin && !readOnly} />
          </Card>
        </Section>
      </div>
    </div>
  );
}

function WorkDays({ userId, initial, editable }: { userId: string; initial: number[]; editable: boolean }) {
  const [days, setDays] = useState(initial);
  const [pending, start] = useTransition();
  const changed = days.slice().sort().join() !== initial.slice().sort().join();
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Working days</p>
      <div className="flex flex-wrap gap-1">
        {[1, 2, 3, 4, 5, 6, 0].map((d) => {
          const on = days.includes(d);
          return (
            <button key={d} type="button" disabled={!editable} aria-pressed={on} onClick={() => setDays(on ? days.filter((x) => x !== d) : [...days, d])}
              className={cn("h-9 w-11 rounded-md border text-sm font-medium transition-colors", on ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground", editable && "hover:border-primary")}>
              {DAYS[d]}
            </button>
          );
        })}
      </div>
      {editable && changed && (
        <Button size="sm" disabled={!days.length} loading={pending} onClick={() => start(async () => {
          const r = await setWorkDaysAction(userId, days);
          if (!r.ok) return void toast.error(r.error);
          toast.success("Working days saved");
        })}>Save working days</Button>
      )}
    </div>
  );
}

export function LeaveList({ userId, leaves, editable, title = "Leave" }: { userId: string | null; leaves: { id: string; from: string; to: string; note: string; name?: string }[]; editable: boolean; title?: string }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const { run, isBusy, busy } = useBusy();
  const act = (key: string, fn: () => Promise<{ ok: boolean; error?: string }>, msg: string) =>
    run(key, async () => {
      const r = await fn();
      if (!r.ok) return void toast.error(r.error);
      toast.success(msg);
    });
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{title}</p>
      <ul className="space-y-1">
        {leaves.map((l) => (
          <li key={l.id} className="flex items-center gap-2 rounded-md bg-muted/50 px-2 py-1.5 text-sm">
            <CalendarOff className="size-4 text-muted-foreground" />
            <span className="flex-1">{l.name && <b>{l.name} · </b>}{fmtDate(l.from, { day: "numeric", month: "short" })}{l.to !== l.from && ` → ${fmtDate(l.to, { day: "numeric", month: "short", year: "numeric" })}`}{l.note && <span className="text-muted-foreground"> · {l.note}</span>}</span>
            {editable && <Button variant="ghost" size="icon-xs" aria-label="Remove" disabled={busy} loading={isBusy(`del:${l.id}`)} onClick={() => act(`del:${l.id}`, () => deleteLeaveAction(l.id), "Removed")}><Trash2 /></Button>}
          </li>
        ))}
        {!leaves.length && <li className="text-sm text-muted-foreground">None.</li>}
      </ul>
      {editable && (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); act("add", () => addLeaveAction({ userId, from, to: to || from, note }), "Added"); setFrom(""); setTo(""); setNote(""); }}>
          {/* BUG-61: leave dates say what they are (the performance range also uses From/To). */}
          <div className="space-y-1"><Label htmlFor="leave-from" className="text-xs">Leave from</Label><Input id="leave-from" type="date" className="h-9 w-36" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor="leave-to" className="text-xs">Leave to</Label><Input id="leave-to" type="date" className="h-9 w-36" min={from} value={to} onChange={(e) => setTo(e.target.value)} /></div>
          <Input className="h-9 min-w-32 flex-1" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Note" />
          <Button size="sm" className="h-9" title={from ? undefined : "Pick the first day of leave"} disabled={!from || (busy && !isBusy("add"))} loading={isBusy("add")}><Plus />Add leave</Button>
        </form>
      )}
    </div>
  );
}
