import { isReadOnly } from "@/lib/domain/permissions";
import Link from "next/link";
import { AlertTriangle, FolderPlus, Hand, ShieldAlert, Sparkles } from "lucide-react";
import { requireBusinessPage } from "@/server/auth";
import { adminDashboard } from "@/server/queries";
import { workloadNext2Weeks } from "@/server/insights";
import { WorkloadBars } from "@/components/pages/workload-bars";
import { PageHeader, Section, Empty, StatCard } from "@/components/pages/section";
import { ProjectCard } from "@/components/pages/project-card";
import { LiveNow } from "@/components/pages/live-now";
import { OpenItemButton } from "@/components/pages/open-item-button";
import { DependencyList } from "@/components/work/dependency-list";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Board3D } from "@/components/pages/board-3d";
import { formatDuration } from "@/lib/domain/time";
import { hoursLabel } from "@/lib/format";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const me = await requireBusinessPage();
  const [d, load] = await Promise.all([adminDashboard(me), workloadNext2Weeks()]);
  const risky = d.projects.filter((p) => p.status === "active" && (p.health === "at_risk" || p.health === "will_miss")).length;
  const working = d.people.filter((p) => p.state === "working").length;
  const attention = d.overEstimate.length + d.staleDeps.length + d.needsReview.length + d.proposed.length + d.blocked.length + d.retest.length;

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle={new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long" })}
        actions={me.isAdmin && <Button asChild><Link href="/projects?new=1"><FolderPlus />New project</Link></Button>}
      />

      <Board3D>
      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Working now" value={`${working} / ${d.people.length}`} />
        <StatCard label="Active projects" value={d.projects.filter((p) => p.status === "active").length} hint={risky ? <span className="font-medium text-destructive">{risky} at risk</span> : "All on track"} />
        <StatCard label="Open dependencies" value={d.openDeps.length} />
        <StatCard label="Needs attention" value={attention} className={attention ? "border-warning/50 bg-warning/5" : ""} />
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-8">
          <Section title="Projects" count={d.projects.length}>
            {d.projects.length ? (
              <div className="grid gap-3 sm:grid-cols-2">{d.projects.map((p) => <ProjectCard key={p.id} p={p} />)}</div>
            ) : (
              <Empty icon={<FolderPlus className="size-8" />} title="No projects yet" hint={me.isAdmin ? <>Add your team on the <Link href="/users" className="font-medium text-primary hover:underline">Team page</Link>, then <Link href="/projects?new=1" className="font-medium text-primary hover:underline">create a project</Link> with a start date and deadline.</> : "Projects will appear here when the admin creates them."} />
            )}
          </Section>

          <Section title="Needs attention" count={attention}>
            {attention === 0 ? (
              <p className="text-sm text-muted-foreground">All clear. 🎉</p>
            ) : (
              <Card className="divide-y gap-0 p-0">
                {d.proposed.map((p) => (
                  <Row key={p.id} icon={<Sparkles className="text-primary" />} title={`Proposed subtask: ${p.title}`} meta={`${p.proposerName} · ${p.projectCode} · under “${p.parentTitle}”`} itemId={p.id} />
                ))}
                {d.needsReview.map((l) => (
                  <Row key={l.id} icon={<ShieldAlert className="text-warning-foreground dark:text-warning" />} title={`Timer auto-paused: ${l.itemTitle}`} meta={`${l.userName} · ${l.workDate} · ${formatDuration(l.durationMin)}`} href={l.href} />
                ))}
                {d.overEstimate.map((i) => (
                  <Row key={i.id} icon={<AlertTriangle className="text-destructive" />} title={i.title} meta={`${i.projectCode} · ${formatDuration(i.loggedMin)} of ${hoursLabel(i.estimateHours)} — over estimate`} itemId={i.id} />
                ))}
                {d.blocked.map((i) => (
                  <Row key={i.id} icon={<Hand className="text-destructive" />} title={`Blocked: ${i.title}`} meta={`${i.projectCode} · waiting on a dependency`} itemId={i.id} />
                ))}
                {d.retest.map((i) => (
                  <Row key={i.id} icon={<ShieldAlert className="text-violet-600 dark:text-violet-300" />} title={`Retest: ${i.title}`} meta={`${i.projectCode} · ${i.issues.awaitingRetest} fixed issue${i.issues.awaitingRetest === 1 ? "" : "s"} waiting for QA`} itemId={i.id} />
                ))}
                {d.staleDeps.map((x) => (
                  <Row key={x.id} icon={<Hand className="text-warning-foreground dark:text-warning" />} title={`${x.requesterName} waiting on ${x.providerName}`} meta={`“${x.description}” · open over 2 days`} itemId={x.workItemId} />
                ))}
              </Card>
            )}
          </Section>
        </div>

        <aside className="min-w-0 space-y-8">
          <Section title="Today" count={d.people.length}>
            <LiveNow people={d.people} />
          </Section>
          <Section title="Workload · next 2 weeks" action={<Link href="/workload" className="text-xs font-medium text-primary hover:underline">Queues →</Link>}>
            <WorkloadBars rows={load} />
          </Section>
          <Section title="Open dependencies" count={d.openDeps.length}>
            <DependencyList deps={d.openDeps.slice(0, 8)} me={me.id} isAdmin={me.isAdmin} readOnly={isReadOnly(me)} empty="No one is blocked." />
          </Section>
        </aside>
      </div>
      </Board3D>
    </>
  );
}

function Row({ icon, title, meta, itemId, href }: { icon: React.ReactNode; title: string; meta: string; itemId?: string; href?: string }) {
  const body = (
    <>
      <span className="[&>svg]:size-4.5">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{title}</span>
        <span className="block truncate text-xs text-muted-foreground">{meta}</span>
      </span>
    </>
  );
  const cls = "flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/50";
  if (href) return <Link href={href} className={cls}>{body}</Link>;
  return <OpenItemButton itemId={itemId!} className={cls}>{body}</OpenItemButton>;
}
