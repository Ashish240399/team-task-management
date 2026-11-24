"use client";
import { ExternalLink, GitBranch } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/badges";
import { HealthBadge } from "@/components/health-badge";
import { CsvButton } from "@/components/csv-button";
import { useWork } from "@/components/work/work-provider";
import { formatDuration } from "@/lib/domain/time";
import { shortSha } from "@/lib/domain/commits";
import { STATUS_LABEL, type Status } from "@/lib/domain/workflow";
import { ORIGIN_LABEL } from "@/lib/domain/origin";
import { OriginTag } from "@/components/origin-tag";
import { csvDateTime, fmtDate, fmtDateTime, labelOf } from "@/lib/format";
import type { projectReport } from "@/server/insights";
import type { Health } from "@/lib/domain/projection";
import { cn } from "@/lib/utils";
import { LateWorkSummary } from "./late-work-summary";
import { SprintBadge } from "@/components/sprint-badge";

type R = Awaited<ReturnType<typeof projectReport>>;

/** RPT-6 project report + RPT-5 QA loop report. */
export function ProjectReport({ r, health, finish, deadline }: { r: R; health: Health; finish: string | null; deadline: string }) {
  const w = useWork();
  const est = r.rows.reduce((s, x) => s + x.estimateMin, 0);
  const act = r.rows.reduce((s, x) => s + x.actualMin, 0);
  const fails = r.loop.filter((l) => l.qaResult === "fail").length;
  const csvItems = [["Item", "Sprint", "Assignee", "Status", "Branch", "Type", "Requested by", "Requested on", "Estimate (h)", "Dev (h)", "Rework (h)", "QA (h)", "Actual (h)", "Variance %", "QA fails"], ...r.rows.map((x) => [x.title, x.sprintName, x.assignee, STATUS_LABEL[x.status as Status], x.branch, ORIGIN_LABEL[x.origin], x.requestedBy, x.requestedAt, x.estimateMin / 60, +(x.devMin / 60).toFixed(2), +(x.reworkMin / 60).toFixed(2), +(x.qaMin / 60).toFixed(2), +(x.actualMin / 60).toFixed(2), x.variancePct, x.qaFails])];
  const csvLoop = [["Item", "Sprint", "Branch", "Submission", "Developer", "Submitted", "Commits", "Fix description", "QA result", "QA reason", "QA by"], ...r.loop.map((l) => [l.itemTitle, l.sprintName, l.branch, l.number, l.developer, csvDateTime(l.submittedAt), l.commits.map((c) => `${c.url} (${c.description})`).join(" | "), l.fixDescription, labelOf(l.qaResult), l.qaReason, l.qaBy])];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="gap-1 p-4"><p className="text-xs text-muted-foreground">Deadline status</p><HealthBadge health={health} className="w-fit" /><p className="text-xs text-muted-foreground">Projected {finish ? fmtDate(finish, { day: "numeric", month: "short" }) : "—"} · due {fmtDate(deadline, { day: "numeric", month: "short" })}</p></Card>
        <Card className="gap-1 p-4"><p className="text-xs text-muted-foreground">Estimate vs actual</p><p className="text-lg font-semibold">{formatDuration(act)} / {formatDuration(est)}</p><p className={cn("text-xs", act > est ? "text-destructive" : "text-muted-foreground")}>{est ? `${act > est ? "+" : ""}${Math.round(((act - est) / est) * 100)}%` : ""}</p></Card>
        <Card className="gap-1 p-4"><p className="text-xs text-muted-foreground">QA failures</p><p className="text-lg font-semibold">{fails}</p><p className="text-xs text-muted-foreground">{r.loop.length} submissions</p></Card>
        <Card className="gap-1 p-4"><p className="text-xs text-muted-foreground">Came in late</p><p className="text-lg font-semibold">{r.rows.filter((x) => x.origin !== "original").length}</p><p className="text-xs text-muted-foreground">of {r.rows.length} items · {r.late.latePct}% of hours</p></Card>
      </div>

      <LateWorkSummary late={r.late} />

      <div className="space-y-2">
        <div className="flex items-center justify-between"><h3 className="text-sm font-semibold">Estimate vs actual per item</h3><CsvButton filename={`${r.project.code}-items.csv`} rows={csvItems} /></div>
        <Card className="overflow-hidden p-0">
          <Table>
            <TableHeader><TableRow><TableHead>Item</TableHead><TableHead className="hidden sm:table-cell">Status</TableHead><TableHead className="hidden md:table-cell">Branch</TableHead><TableHead className="text-right">Est</TableHead><TableHead className="text-right">Actual</TableHead><TableHead className="text-right">±</TableHead><TableHead className="hidden text-right sm:table-cell">QA fails</TableHead></TableRow></TableHeader>
            <TableBody>
              {r.rows.map((x) => (
                <TableRow key={x.id} className="cursor-pointer" onClick={() => w.openItem(x.id)}>
                  <TableCell className="max-w-56"><span className="block truncate font-medium">{x.title}</span><span className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground"><SprintBadge name={x.sprintName} />{x.assignee}<OriginTag origin={x.origin} requestedBy={x.requestedBy} /></span></TableCell>
                  <TableCell className="hidden sm:table-cell"><StatusBadge status={x.status as Status} /></TableCell>
                  <TableCell className="hidden max-w-40 md:table-cell"><span className="block truncate font-mono text-xs" title={x.branch || undefined}>{x.branch || <span className="text-muted-foreground">—</span>}</span></TableCell>
                  <TableCell className="text-right tabular-nums">{formatDuration(x.estimateMin)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatDuration(x.actualMin)}{x.reworkMin > 0 && <span className="block text-[11px] text-muted-foreground">rework {formatDuration(x.reworkMin)}</span>}</TableCell>
                  <TableCell className={cn("text-right tabular-nums", x.variancePct > 0 ? "text-destructive" : "text-success")}>{x.estimateMin ? `${x.variancePct > 0 ? "+" : ""}${x.variancePct}%` : "—"}</TableCell>
                  <TableCell className="hidden text-right sm:table-cell">{x.qaFails || ""}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between"><h3 className="text-sm font-semibold">QA loop</h3><CsvButton filename={`${r.project.code}-qa-loop.csv`} rows={csvLoop} /></div>
        <Card className="gap-0 divide-y p-0">
          {r.loop.map((l, i) => (
            <div key={i} className="space-y-1 px-4 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <button className="font-medium hover:underline" onClick={() => w.openItem(l.itemId)}>{l.itemTitle}</button>
                <SprintBadge name={l.sprintName} />
                <span className="text-muted-foreground">#{l.number} · {l.developer} · {fmtDateTime(l.submittedAt)}</span>
                <Badge className={cn("ml-auto border-0", l.qaResult === "pass" ? "bg-success/15 text-success" : l.qaResult === "fail" ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground")}>{l.qaResult === "pass" ? "Passed" : l.qaResult === "fail" ? "Failed" : l.qaResult === "not_required" ? "No QA" : "Pending"}</Badge>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 text-xs">
                {l.branch && <span className="inline-flex min-w-0 items-center gap-1 font-mono text-muted-foreground [overflow-wrap:anywhere]"><GitBranch className="size-3 shrink-0" />{l.branch}</span>}
                {l.commits.map((c) => <a key={c.commitId} href={c.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-mono text-primary hover:underline">{shortSha(c.commitId)}<ExternalLink className="size-3" /></a>)}
              </div>
              {l.fixDescription && <p className="text-xs"><b>Fix:</b> {l.fixDescription}</p>}
              {l.qaReason && <p className="text-xs text-destructive">QA ({l.qaBy}): {l.qaReason}</p>}
            </div>
          ))}
          {!r.loop.length && <p className="p-6 text-center text-sm text-muted-foreground">No submissions yet.</p>}
        </Card>
      </div>
    </div>
  );
}
