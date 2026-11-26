"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Coffee, Download, Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useWork } from "@/components/work/work-provider";
import { StatCard } from "@/components/pages/section";
import { formatDuration } from "@/lib/domain/time";
import { fmtTime } from "@/lib/format";
import type { dailyWorkReport, UserLite } from "@/server/queries";
import { cn } from "@/lib/utils";
import { dailyCsv, segmentTags } from "./daily-csv";

type Data = Awaited<ReturnType<typeof dailyWorkReport>>;
const COLORS = ["bg-indigo-500", "bg-emerald-500", "bg-amber-500", "bg-sky-500", "bg-rose-500", "bg-violet-500", "bg-teal-500", "bg-orange-500"];

function shiftDate(d: string, days: number) {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + days);
  return x.toISOString().slice(0, 10);
}


export function DailyReportView({ data, people, today }: { data: Data; people: UserLite[]; today: string }) {
  const router = useRouter();
  const sp = useSearchParams();
  const w = useWork();
  const r = data.report;
  const go = (patch: Record<string, string>) => {
    const q = new URLSearchParams(sp.toString());
    Object.entries(patch).forEach(([k, v]) => q.set(k, v));
    router.push(`/reports?${q}`);
  };
  const color = (id: string) => COLORS[Math.max(0, r.perTask.findIndex((t) => t.workItemId === id)) % COLORS.length];

  // Timeline window: first start → last stop, padded, at least 8:00–19:00 IST.
  const dayStart = new Date(data.dayStart).getTime();
  const h = (n: number) => dayStart + n * 3_600_000;
  const from = Math.min(h(8), r.firstStart ? new Date(r.firstStart).getTime() - 1_800_000 : h(8));
  const to = Math.max(h(19), r.lastStop ? new Date(r.lastStop).getTime() + 1_800_000 : h(19));
  const pos = (iso: string) => ((new Date(iso).getTime() - from) / (to - from)) * 100;
  const hours: number[] = [];
  for (let t = Math.ceil((from - dayStart) / 3_600_000); h(t) <= to; t += 2) hours.push(t);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        {people.length > 0 && (
          <Select value={data.user.id} onValueChange={(v) => go({ user: v })}>
            <SelectTrigger className="h-10 w-48"><SelectValue /></SelectTrigger>
            <SelectContent>{people.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
          </Select>
        )}
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" className="size-10" aria-label="Previous day" onClick={() => go({ date: shiftDate(data.date, -1) })}><ChevronLeft /></Button>
          <Input type="date" className="h-10 w-40" value={data.date} max={today} onChange={(e) => e.target.value && go({ date: e.target.value })} aria-label="Date" />
          <Button variant="outline" size="icon" className="size-10" aria-label="Next day" disabled={data.date >= today} onClick={() => go({ date: shiftDate(data.date, 1) })}><ChevronRight /></Button>
        </div>
        {data.date !== today && <Button variant="ghost" onClick={() => go({ date: today })}>Today</Button>}
        <Button
          variant="outline"
          className="ml-auto h-10"
          disabled={!data.segments.length}
          onClick={() => {
            const url = URL.createObjectURL(new Blob([dailyCsv(data)], { type: "text/csv" }));
            const a = Object.assign(document.createElement("a"), { href: url, download: `daily-${data.user.name}-${data.date}.csv` });
            a.click();
            URL.revokeObjectURL(url);
          }}
        >
          <Download />CSV
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Worked" value={formatDuration(r.workedMin)} hint={<>{formatDuration(r.workedMin)} of {formatDuration(r.capacityMin)} · {r.utilizationPct}%<Progress value={Math.min(100, r.utilizationPct)} className="mt-2 h-1.5" /></>} />
        <StatCard label="Breaks" value={formatDuration(r.breakMin)} hint={`${r.breakCount} break${r.breakCount === 1 ? "" : "s"}`} />
        <StatCard label="First start" value={r.firstStart ? fmtTime(r.firstStart) : "—"} />
        <StatCard label="Last stop" value={data.segments.some((s) => s.running) ? "Running" : r.lastStop ? fmtTime(r.lastStop) : "—"} />
      </div>

      <Card className="gap-3 p-4">
        <p className="text-sm font-semibold">Day timeline</p>
        {data.segments.length ? (
          <>
            <div className="max-h-64 space-y-1 overflow-y-auto rounded-lg">
              {r.perTask.map((task) => (
                <div key={task.workItemId} role="group" aria-label={`Timeline: ${task.title}`} className="relative h-8 overflow-hidden rounded-sm bg-muted">
                  {r.breaks.map((b, i) => (
                    <Tooltip key={`b${i}`}>
                      <TooltipTrigger asChild>
                        <div className="absolute inset-y-2 bg-[repeating-linear-gradient(45deg,transparent,transparent_3px,rgba(0,0,0,0.08)_3px,rgba(0,0,0,0.08)_6px)]" style={{ left: `${pos(b.from)}%`, width: `${pos(b.to) - pos(b.from)}%` }} />
                      </TooltipTrigger>
                      <TooltipContent>{b.reason} · {fmtTime(b.from)}–{fmtTime(b.to)}</TooltipContent>
                    </Tooltip>
                  ))}
                  {data.segments.filter((s) => s.workItemId === task.workItemId).map((s, i) => (
                    <Tooltip key={i}>
                      <TooltipTrigger asChild>
                        <button onClick={() => w.openItem(s.workItemId)} className={cn("absolute inset-y-0 min-w-1 rounded-sm", color(s.workItemId), s.running && "animate-pulse")} style={{ left: `${pos(s.startedAt)}%`, width: `${pos(s.endedAt) - pos(s.startedAt)}%` }} aria-label={s.title} />
                      </TooltipTrigger>
                      <TooltipContent>{s.title} · {fmtTime(s.startedAt)}–{s.running ? "now" : fmtTime(s.endedAt)} · {formatDuration(s.durationMin)}</TooltipContent>
                    </Tooltip>
                  ))}
                </div>
              ))}
            </div>
            <div className="relative h-4 text-[10px] text-muted-foreground">
              {hours.map((t) => <span key={t} className="absolute -translate-x-1/2" style={{ left: `${pos(new Date(h(t)).toISOString())}%` }}>{String(((t % 24) + 24) % 24).padStart(2, "0")}:00</span>)}
            </div>
          </>
        ) : (
          <p className="py-6 text-center text-sm text-muted-foreground">No time logged on this day.</p>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="gap-3 p-4">
          <p className="text-sm font-semibold">Tasks worked on</p>
          {r.perTask.map((t) => (
            <button key={t.workItemId} onClick={() => w.openItem(t.workItemId)} className="flex items-center gap-3 rounded-md p-1 text-left text-sm hover:bg-muted">
              <span className={cn("size-3 shrink-0 rounded-sm", color(t.workItemId))} />
              <span className="min-w-0 flex-1 truncate"><span className="text-xs font-semibold text-muted-foreground">{t.projectCode}</span> {t.title}</span>
              <span className="font-medium tabular-nums">{formatDuration(t.minutes)}</span>
            </button>
          ))}
          {!r.perTask.length && <p className="text-sm text-muted-foreground">—</p>}
        </Card>
        <Card className="gap-3 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold"><Coffee className="size-4" />Breaks by reason</p>
          {Object.entries(r.breaksByReason).map(([reason, m]) => (
            <div key={reason} className="flex justify-between text-sm"><span>{reason}</span><span className="font-medium tabular-nums">{formatDuration(m)}</span></div>
          ))}
          {!r.breakCount && <p className="text-sm text-muted-foreground">No breaks recorded.</p>}
          <div className="mt-auto border-t pt-3">
            <p className="mb-2 text-sm font-semibold">Segments</p>
            <ul className="space-y-1 text-sm">
              {data.segments.map((s, i) => (
                <li key={i} className="flex items-center gap-2">
                  {s.running ? <Play className="size-3 text-success" /> : <Square className="size-3 text-muted-foreground" />}
                  <span className="tabular-nums text-muted-foreground">{fmtTime(s.startedAt)}–{s.running ? "now" : fmtTime(s.endedAt)}</span>
                  <span className="min-w-0 flex-1 truncate">{s.title}</span>
                  {segmentTags(s).map((t) => <span key={t} className="rounded bg-muted px-1.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{t}</span>)}
                  {s.pauseReason && <span className="text-xs text-muted-foreground">{s.pauseReason}</span>}
                </li>
              ))}
            </ul>
          </div>
        </Card>
      </div>
    </div>
  );
}
