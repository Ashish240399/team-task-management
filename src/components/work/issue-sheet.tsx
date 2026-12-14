"use client";
import { useState } from "react";
import { Bug, CheckCircle2, ChevronDown, MessageSquare, RotateCcw, Wrench, XCircle } from "lucide-react";
import { DropCount, Pill, type Fx, type Lead, type Tone } from "@/components/marks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ISSUE_LABEL, SEVERITIES, issueCounts, lastFixedBy, type IssueAction, type IssueStatus, type Severity } from "@/lib/domain/issues";
import { fmtDateTime } from "@/lib/format";
import type { IssueView } from "@/server/queries";
import { cn } from "@/lib/utils";

type Can = { fixIssues: boolean; qaIssues: boolean; logIssue: boolean };
type Props = {
  issues: IssueView[];
  readOnly?: boolean;
  can: Can;
  busy?: string | null;
  onAction: (issueId: string, action: IssueAction, comment?: string) => void;
  onComment: (issueId: string, comment: string) => void;
  /** Resolves true when saved; the form stays open (with its text) if saving failed. */
  onCreate: (input: { title: string; description: string; severity: Severity }) => void | Promise<boolean>;
  /** BUG-11: open the new-issue form straight away (the "Log issue" button). */
  autoAdd?: boolean;
  /** Current user — hides Verify on a fix they made themselves. */
  me?: string;
};

/** An issue's state: an open one pings, a reopened one sounds the alarm, a fix awaiting retest is scanned. */
const ISSUE_PILL: Record<IssueStatus, { tone: Tone; lead: Lead; fx?: Fx; struck?: boolean }> = {
  open: { tone: "danger", lead: { kind: "dot", motion: "ping" } },
  reopened: { tone: "danger", lead: { kind: "dot", motion: "ping" }, fx: "alarm" },
  fixed: { tone: "info", lead: { kind: "scan" } },
  verified: { tone: "success", lead: { kind: "glyph", glyph: "check", draw: true }, fx: "shimmer-once" },
  not_a_bug: { tone: "muted", lead: { kind: "glyph", glyph: "slash" }, struck: true },
};

export function IssueStatusMark({ status, className }: { status: IssueStatus; className?: string }) {
  const p = ISSUE_PILL[status];
  return <Pill tone={p.tone} lead={p.lead} fx={p.fx} struck={p.struck} className={className}>{ISSUE_LABEL[status]}</Pill>;
}
const SEV_STYLE: Record<Severity, string> = { low: "text-muted-foreground", medium: "text-foreground/70", high: "text-orange-600 dark:text-orange-400", critical: "font-semibold text-destructive" };

export function countsLine(statuses: IssueStatus[]) {
  const c = issueCounts(statuses);
  return [`${c.unresolved} open`, `${c.awaitingRetest} to retest`, `${c.verified} verified`, ...(c.notABug ? [`${c.notABug} not a bug`] : [])].join(" · ");
}

/** The task's bug sheet: who logged what and when, the developer's fix, QA's retest, and every comment. */
export function IssueSheet({ issues, can, busy, onAction, onComment, onCreate, me, autoAdd, readOnly = false }: Props) {
  const [adding, setAdding] = useState(!!autoAdd && can.logIssue);
  const c = issueCounts(issues.map((i) => i.status));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={cn("text-sm font-medium", c.unresolved ? "text-destructive" : "text-muted-foreground")}>{issues.length ? countsLine(issues.map((i) => i.status)) : "No issues logged."}</p>
        {can.logIssue && !adding && (
          <Button size="sm" variant="outline" onClick={() => setAdding(true)}><Bug />Log issue</Button>
        )}
      </div>
      {adding && <NewIssue onCancel={() => setAdding(false)} onSave={async (v) => { if ((await onCreate(v)) !== false) setAdding(false); }} busy={busy === "create"} />}
      <ul className="space-y-2">
        {issues.map((i) => <IssueRow key={i.id} i={i} can={can} me={me} busy={busy} readOnly={readOnly} onAction={onAction} onComment={onComment} />)}
      </ul>
    </div>
  );
}

function NewIssue({ onSave, onCancel, busy }: { onSave: (v: { title: string; description: string; severity: Severity }) => void; onCancel: () => void; busy: boolean }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [severity, setSeverity] = useState<Severity>("medium");
  return (
    <form className="space-y-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3" onSubmit={(e) => { e.preventDefault(); if (title.trim()) onSave({ title: title.trim(), description: description.trim(), severity }); }}>
      <div className="grid gap-2 sm:grid-cols-[1fr_130px]">
        <div className="space-y-1"><Label htmlFor="ni-title">Title</Label><Input id="ni-title" autoFocus className="h-10" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. 500 error on wrong password" /></div>
        <div className="space-y-1">
          <Label>Severity</Label>
          <Select value={severity} onValueChange={(v) => setSeverity(v as Severity)}>
            <SelectTrigger className="h-10 w-full capitalize"><SelectValue /></SelectTrigger>
            <SelectContent>{SEVERITIES.map((s) => <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-1"><Label htmlFor="ni-desc">Description</Label><Textarea id="ni-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Steps, what you expected, what happened, links" /></div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>
        <Button size="sm" disabled={!title.trim()} loading={busy}>Add issue</Button>
      </div>
    </form>
  );
}

type Pending = { kind: IssueAction | "comment"; label: string; prompt: string } | null;

function IssueRow({ i, can, me, busy, onAction, onComment, readOnly }: { readOnly: boolean; i: IssueView; can: Can; me?: string; busy?: string | null; onAction: Props["onAction"]; onComment: Props["onComment"] }) {
  const ownFix = !!me && lastFixedBy(i.events) === me;
  const unresolved = i.status === "open" || i.status === "reopened";
  // Start expanded when the issue is waiting on you.
  const [open, setOpen] = useState((unresolved && (can.fixIssues || !can.qaIssues)) || (i.status === "fixed" && can.qaIssues));
  const [pending, setPending] = useState<Pending>(null);
  const [text, setText] = useState("");
  const lastComment = [...i.events].reverse().find((e) => e.comment);
  const ask = (p: Pending) => { setPending(p); setText(""); setOpen(true); };
  const save = () => {
    if (!pending || !text.trim()) return;
    if (pending.kind === "comment") onComment(i.id, text.trim());
    else onAction(i.id, pending.kind, text.trim());
    setPending(null);
    setText("");
  };
  const key = (a: string) => `${a}:${i.id}`;

  return (
    <li id={`issue-${i.id}`} aria-label={`#${i.number} ${i.title}`} className={cn("rounded-lg border bg-card", unresolved && "border-destructive/30")}>
      <button className="flex w-full items-start gap-2 p-3 text-left" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="pt-0.5 font-mono text-xs text-muted-foreground">#{i.number}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{i.title}</span>
          <span className="block text-xs text-muted-foreground">
            <span className={cn("capitalize", SEV_STYLE[i.severity])}>{i.severity}</span> · {i.createdByName} · {fmtDateTime(i.createdAt)}
            {lastComment?.comment && !open && <> · “{lastComment.comment.slice(0, 60)}”</>}
          </span>
        </span>
        <IssueStatusMark status={i.status} />
        <ChevronDown className={cn("mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="space-y-3 border-t px-3 pb-3 pt-2">
          {i.description && <p className="whitespace-pre-wrap text-sm">{i.description}</p>}
          <ol className="space-y-1.5 border-l pl-3 text-xs">
            {i.events.map((e, idx) => (
              <li key={idx}>
                <span className="font-medium">{e.byName}</span>{" "}
                <span className="text-muted-foreground">{e.kind === "comment" ? "commented" : e.status === "open" ? "logged it" : `→ ${ISSUE_LABEL[e.status!]}`} · {fmtDateTime(e.at)}</span>
                {e.comment && <span className="block whitespace-pre-wrap rounded bg-muted/60 px-2 py-1 text-foreground">{e.comment}</span>}
              </li>
            ))}
          </ol>

          {pending ? (
            <div className="space-y-2">
              <Label htmlFor={`pc-${i.id}`}>{pending.prompt}</Label>
              <Textarea id={`pc-${i.id}`} rows={2} autoFocus value={text} onChange={(e) => setText(e.target.value)} />
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
                <Button size="sm" disabled={!text.trim()} loading={busy === key(pending.kind)} onClick={save}>Save</Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {can.fixIssues && unresolved && <Button size="sm" onClick={() => ask({ kind: "fix", label: "Mark fixed", prompt: "What did you change?" })}><Wrench />Mark fixed</Button>}
              {can.qaIssues && i.status === "fixed" && !ownFix && (
                <Button size="sm" className="bg-success text-success-foreground hover:bg-success/90" loading={busy === key("verify")} onClick={() => onAction(i.id, "verify", undefined)}><CheckCircle2 />Done</Button>
              )}
              {can.qaIssues && (i.status === "fixed" || i.status === "verified") && (
                <Button size="sm" variant="outline" onClick={() => ask({ kind: "reopen", label: "Reopen", prompt: "What's still wrong?" })}><RotateCcw />Reopen</Button>
              )}
              {can.qaIssues && (unresolved || i.status === "fixed") && (
                <Button size="sm" variant="ghost" onClick={() => ask({ kind: "notABug", label: "Not a bug", prompt: "Why isn't this a bug?" })}><XCircle />Not a bug</Button>
              )}
              {!readOnly && <Button size="sm" variant="ghost" onClick={() => ask({ kind: "comment", label: "Comment", prompt: "Comment" })}><MessageSquare />Comment</Button>}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

export function IssueBadge({ issues, className }: { issues?: { unresolved: number; awaitingRetest: number }; className?: string }) {
  if (!issues || (!issues.unresolved && !issues.awaitingRetest)) return null;
  return issues.unresolved ? (
    <DropCount count={issues.unresolved} tone="danger" wobble className={className}>open issue{issues.unresolved === 1 ? "" : "s"}</DropCount>
  ) : (
    <DropCount count={issues.awaitingRetest} tone="flow" className={className}>to retest</DropCount>
  );
}

