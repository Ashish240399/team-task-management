"use client";
import { useState } from "react";
import { Bug } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CsvButton } from "@/components/csv-button";
import { useWork } from "@/components/work/work-provider";
import { ISSUE_STYLE, countsLine } from "@/components/work/issue-sheet";
import { ISSUE_LABEL, type IssueStatus } from "@/lib/domain/issues";
import { csvDateTime, fmtDateTime, labelOf } from "@/lib/format";
import type { IssueView } from "@/server/queries";
import { cn } from "@/lib/utils";

const FILTERS: { id: string; label: string; match: (s: IssueStatus) => boolean }[] = [
  { id: "todo", label: "To fix", match: (s) => s === "open" || s === "reopened" },
  { id: "retest", label: "To retest", match: (s) => s === "fixed" },
  { id: "closed", label: "Closed", match: (s) => s === "verified" || s === "not_a_bug" },
  { id: "all", label: "All", match: () => true },
];

/** Every issue across the project's tasks — how much is left to fix. */
export function ProjectIssues({ issues, code }: { issues: IssueView[]; code: string }) {
  const w = useWork();
  const [filter, setFilter] = useState("todo");
  const f = FILTERS.find((x) => x.id === filter)!;
  const rows = issues.filter((i) => f.match(i.status));
  const lastDev = (i: IssueView) => [...i.events].reverse().find((e) => e.status === "fixed")?.comment;
  const csv = [
    ["Task", "#", "Title", "Severity", "Status", "Logged by", "Logged at", "Description", "Latest fix comment", "History"],
    ...issues.map((i) => [i.itemTitle ?? "", i.number, i.title, labelOf(i.severity), ISSUE_LABEL[i.status], i.createdByName, csvDateTime(i.createdAt), i.description, lastDev(i) ?? "", i.events.map((e) => `${csvDateTime(e.at)} ${e.byName}: ${e.kind === "comment" ? "comment" : e.status ? ISSUE_LABEL[e.status] : ""}${e.comment ? ` — ${e.comment}` : ""}`).join(" | ")]),
  ];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm font-medium">{issues.length ? countsLine(issues.map((i) => i.status)) : "No issues logged yet."}</p>
        <div className="flex gap-1">
          {FILTERS.map((x) => (
            <Button key={x.id} size="sm" variant={filter === x.id ? "secondary" : "ghost"} onClick={() => setFilter(x.id)}>
              {x.label} <span className="text-muted-foreground">{issues.filter((i) => x.match(i.status)).length}</span>
            </Button>
          ))}
        </div>
        <CsvButton filename={`${code}-issues.csv`} rows={csv} />
      </div>
      <Card className="gap-0 divide-y p-0">
        {rows.map((i) => (
          <button key={i.id} onClick={() => w.openItem(i.workItemId)} className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-muted/40">
            <Bug className={cn("mt-0.5 size-4 shrink-0", i.status === "open" || i.status === "reopened" ? "text-destructive" : "text-muted-foreground")} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm"><span className="font-mono text-xs text-muted-foreground">#{i.number}</span> <span className="font-medium">{i.title}</span></span>
              <span className="block truncate text-xs text-muted-foreground">
                {i.itemTitle} · <span className="capitalize">{i.severity}</span> · {i.createdByName} · {fmtDateTime(i.createdAt)}
                {lastDev(i) && <> · fix: “{lastDev(i)}”</>}
              </span>
            </span>
            <Badge className={cn("shrink-0 border-0", ISSUE_STYLE[i.status])}>{ISSUE_LABEL[i.status]}</Badge>
          </button>
        ))}
        {!rows.length && <p className="p-6 text-center text-sm text-muted-foreground">{issues.length ? `Nothing ${f.label.toLowerCase()}.` : "QA logs issues on a task while testing it."}</p>}
      </Card>
    </div>
  );
}
