import { isReadOnly } from "@/lib/domain/permissions";
import Link from "next/link";
import { CheckCircle2, Coffee } from "lucide-react";
import { requireUser } from "@/server/auth";
import { myWork } from "@/server/queries";
import { myPendingTime } from "@/server/insights";
import { ManualTimeButton } from "@/components/pages/manual-time-button";
import { fmtDateTime } from "@/lib/format";
import { PageHeader, Section, Empty, StatCard } from "@/components/pages/section";
import { ItemList } from "@/components/pages/item-list";
import { DependencyList } from "@/components/work/dependency-list";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { formatDuration } from "@/lib/domain/time";
import type { Status } from "@/lib/domain/workflow";

export const metadata = { title: "My work" };

const GROUPS: { title: string; statuses: Status[]; hint?: string }[] = [
  { title: "Fix these first — QA failed", statuses: ["qa_failed"] },
  { title: "In progress", statuses: ["in_progress", "partial", "paused"] },
  { title: "Blocked", statuses: ["blocked"], hint: "Waiting on a dependency" },
  { title: "To do", statuses: ["todo"] },
  { title: "With QA", statuses: ["ready_for_qa", "in_qa"] },
];

export default async function MyWorkPage() {
  const me = await requireUser();
  const [d, pendingTime] = await Promise.all([myWork(me), myPendingTime(me)]);
  const pct = d.capacityMin ? Math.min(100, Math.round((d.todayMin / d.capacityMin) * 100)) : 0;
  const hello = me.name.split(" ")[0];

  return (
    <>
      <PageHeader title={`Hi ${hello} 👋`} subtitle="Everything assigned to you, across all projects." actions={!isReadOnly(me) && <ManualTimeButton items={d.items.map((i) => ({ id: i.id, title: i.title, projectCode: i.projectCode }))} />} />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Today" value={formatDuration(d.todayMin)} hint={<Progress value={pct} className="mt-2 h-1.5" />} />
        <StatCard label="This week" value={formatDuration(d.weekMin)} />
        <StatCard label="Open items" value={d.items.length} />
        <StatCard label="Requested from me" value={d.requestedFromMe.length} className={d.requestedFromMe.length ? "border-warning/50 bg-warning/5" : ""} />
      </div>

      <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
        <div className="space-y-8">
          {d.items.length === 0 && <Empty icon={<CheckCircle2 className="size-8" />} title="You’re all caught up" hint="New assignments will show up here and in your notifications." />}
          {GROUPS.map((g) => {
            const rows = d.items.filter((i) => g.statuses.includes(i.status));
            if (!rows.length) return null;
            return (
              <Section key={g.title} title={g.title} count={rows.length}>
                <ItemList items={rows} me={me.id} readOnly={isReadOnly(me)} />
              </Section>
            );
          })}
        </div>

        <aside className="space-y-8">
          <Section title="Requested from me" count={d.requestedFromMe.length}>
            <DependencyList deps={d.requestedFromMe} me={me.id} readOnly={isReadOnly(me)} empty="No one is waiting on you." />
          </Section>
          <Section title="I’m waiting on" count={d.waitingOn.length}>
            <DependencyList deps={d.waitingOn} me={me.id} readOnly={isReadOnly(me)} empty="You’re not waiting on anyone." />
          </Section>
          {pendingTime.length > 0 && (
            <Section title="Waiting for approval" count={pendingTime.length}>
              <ul className="space-y-2">
                {pendingTime.map((p) => (
                  <li key={p.id} className="rounded-lg border bg-card p-3 text-sm">
                    <p className="font-medium">{p.item}</p>
                    <p className="text-xs text-muted-foreground">{p.kind === "manual" ? "Manual entry" : "Correction"} · {formatDuration(p.durationMin)} · {fmtDateTime(p.at)}</p>
                  </li>
                ))}
              </ul>
            </Section>
          )}
          <div className="flex items-center gap-3 rounded-xl border bg-muted/40 p-4 text-sm">
            <Coffee className="size-5 shrink-0 text-muted-foreground" />
            <span className="flex-1">See your full day: worked time, breaks and tasks.</span>
            <Button asChild size="sm" variant="outline"><Link href="/reports">My day</Link></Button>
          </div>
        </aside>
      </div>
    </>
  );
}
