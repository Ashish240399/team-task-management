"use client";
import { useEffect, useState } from "react";
import { CheckCircle2, GitBranch, GitCommitHorizontal, Plus, Trash2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { parseCommitLink, shortSha } from "@/lib/domain/commits";
import { parseBranch } from "@/lib/domain/branch";
import { cn } from "@/lib/utils";

export type SubmitPayload = {
  commits: { url: string; description: string }[];
  fixDescription?: string;
  note?: string;
  qaReady: boolean;
  branch?: string;
};

type Props = {
  submissionNumber: number;
  qaRequiredDefault: boolean;
  /** BUG-03: item failed QA before — "No QA needed" isn't allowed. */
  qaLocked?: boolean;
  lastFailReason?: string | null;
  /** Prefill for the fix description, built from the issues the developer marked fixed. */
  fixPrefill?: string;
  pending?: boolean;
  onSubmit: (p: SubmitPayload) => void;
  /** BUG-19: commit IDs already submitted on this item, flagged before submit. */
  usedCommitIds?: string[];
  /** BUG-58: minutes logged on the item; 0 shows a warning before submitting. */
  loggedMin?: number;
  /** The item has no branch yet (started before branches were required) — ask for it here. */
  needsBranch?: boolean;
  /** BUG-15: tells the dialog whether closing would lose typed input. */
  onDirtyChange?: (dirty: boolean) => void;
};

const PROVIDER = { github: "GitHub", gitlab: "GitLab" } as const;

export function SubmitForm({ submissionNumber, qaRequiredDefault, qaLocked, lastFailReason, fixPrefill, pending, onSubmit, onDirtyChange, loggedMin, usedCommitIds = [], needsBranch = false }: Props) {
  const [rows, setRows] = useState([{ url: "", description: "" }]);
  const [branch, setBranch] = useState("");
  const branchCheck = parseBranch(branch);
  const [fix, setFix] = useState(fixPrefill ?? "");
  const [note, setNote] = useState("");
  const [qa, setQa] = useState(qaRequiredDefault || qaLocked ? "yes" : "no");
  const needsFix = submissionNumber >= 2;
  const isDirty = rows.some((r) => r.url.trim() || r.description.trim()) || note.trim() !== "" || branch.trim() !== "" || fix !== (fixPrefill ?? "");
  useEffect(() => onDirtyChange?.(isDirty), [isDirty, onDirtyChange]);

  const parsed = rows.map((r) => {
    if (!r.url.trim()) return null;
    const p = parseCommitLink(r.url);
    if (p.ok && usedCommitIds.some((u) => u.toLowerCase() === p.value.commitId.toLowerCase())) return { ok: false as const, error: "This commit was already submitted on this item" };
    return p;
  });
  const hasCommitInput = (r: (typeof rows)[number]) => !!(r.url.trim() || r.description.trim());
  const valid =
    rows.every((r, i) => !hasCommitInput(r) || (parsed[i]?.ok && r.description.trim())) && (!needsFix || fix.trim().length > 0) && (!needsBranch || branchCheck.ok);

  const missing = [
    ...(needsBranch && !branchCheck.ok ? [branch.trim() ? "a valid branch name" : "the branch name"] : []),
    ...(needsFix && !fix.trim() ? ["what was failing and how you fixed it"] : []),
    ...rows.flatMap((r, i) => {
      if (!hasCommitInput(r)) return [];
      const n = rows.length > 1 ? ` ${i + 1}` : "";
      return [
        ...(!r.url.trim() ? [`commit link${n}`] : parsed[i]?.ok ? [] : [`a valid commit link${n}`]),
        ...(!r.description.trim() ? [n ? `what commit${n} does` : "what the commit does"] : []),
      ];
    }),
  ];

  const update = (i: number, patch: Partial<(typeof rows)[number]>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        onSubmit({
          commits: rows.filter(hasCommitInput).map((r) => ({ url: r.url.trim(), description: r.description.trim() })),
          fixDescription: needsFix ? fix.trim() : undefined,
          note: note.trim() || undefined,
          qaReady: qaLocked || qa === "yes",
          ...(needsBranch && branchCheck.ok ? { branch: branchCheck.value } : {}),
        });
      }}
    >
      {needsBranch && (
        <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
          <Label htmlFor="branch" className="flex items-center gap-1.5">
            <GitBranch className="size-4 text-muted-foreground" />
            <span>Branch name <span className="text-destructive" aria-hidden>*</span></span>
          </Label>
          <p className="text-xs text-muted-foreground">This task has no branch recorded yet. Add the branch you worked on.</p>
          <Input id="branch" className="h-10 font-mono text-xs" value={branch} onChange={(e) => setBranch(e.target.value)} placeholder="e.g. feature/login-page" aria-invalid={branch.trim() ? !branchCheck.ok : undefined} autoComplete="off" spellCheck={false} />
          {branch.trim() && !branchCheck.ok && <p className="flex items-center gap-1.5 text-xs text-destructive"><AlertCircle className="size-3.5" />{branchCheck.error}</p>}
        </div>
      )}

      {needsFix && (
        <div className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
          {lastFailReason && (
            <p className="text-sm">
              <span className="font-medium text-destructive">QA said:</span> “{lastFailReason}”
            </p>
          )}
          <Label htmlFor="fix">What was failing and how did you fix it? <span className="text-destructive" aria-hidden>*</span></Label>
          <Textarea id="fix" value={fix} onChange={(e) => setFix(e.target.value)} placeholder="e.g. Null user caused a 500 — now returns 401" rows={Math.min(6, Math.max(2, fix.split("\n").length))} />
        </div>
      )}

      <div className="space-y-4">
        <p className="text-xs text-muted-foreground">Commit links are optional. If you add a commit, include its link and description.</p>
        {rows.map((r, i) => {
          const p = parsed[i];
          return (
            <div key={i} className="space-y-2 rounded-lg border bg-muted/30 p-3">
              <div className="flex items-center justify-between">
                <Label htmlFor={`url-${i}`} className="flex items-center gap-1.5">
                  <GitCommitHorizontal className="size-4 text-muted-foreground" />
                  <span>Commit link {i + 1} (optional)</span>
                </Label>
                {rows.length > 1 && (
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove commit ${i + 1}`} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>
                    <Trash2 />
                  </Button>
                )}
              </div>
              <Input
                id={`url-${i}`}
                aria-label={`Commit link ${i + 1}`}
                inputMode="url"
                placeholder="https://github.com/org/repo/commit/a1b2c3d"
                value={r.url}
                onChange={(e) => update(i, { url: e.target.value })}
                aria-invalid={p ? !p.ok : undefined}
                className="h-10 font-mono text-xs"
              />
              {p && (
                <p className={cn("flex items-center gap-1.5 text-xs", p.ok ? "text-success" : "text-destructive")}>
                  {p.ok ? <CheckCircle2 className="size-3.5" /> : <AlertCircle className="size-3.5" />}
                  {p.ok ? `${PROVIDER[p.value.provider]} · ${p.value.repo} · ${shortSha(p.value.commitId)}` : p.error}
                </p>
              )}
              <Input
                aria-label={`What does commit ${i + 1} do?`}
                aria-required={hasCommitInput(r)}
                placeholder="What does this commit do?"
                value={r.description}
                onChange={(e) => update(i, { description: e.target.value })}
                className="h-10"
              />
            </div>
          );
        })}
        <Button type="button" variant="outline" className="w-full" onClick={() => setRows((rs) => [...rs, { url: "", description: "" }])}>
          <Plus /> Add another commit
        </Button>
      </div>

      <div className="space-y-2">
        <Label>Ready for QA?</Label>
        <RadioGroup value={qaLocked ? "yes" : qa} onValueChange={setQa} className="grid grid-cols-2 gap-2">
          {[
            { v: "yes", label: "Yes, QA can start" },
            { v: "no", label: "No QA needed" },
          ].map((o) => (
            <Label
              key={o.v}
              htmlFor={`qa-${o.v}`}
              className="flex cursor-pointer items-center gap-2 rounded-lg border p-3 font-normal has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50"
            >
              <RadioGroupItem id={`qa-${o.v}`} value={o.v} aria-label={o.label} disabled={qaLocked && o.v === "no"} />
              {o.label}
            </Label>
          ))}
        </RadioGroup>
        {qaLocked && <p className="text-xs text-muted-foreground">This item failed QA, so it goes back to QA for a retest.</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="note">Note (optional)</Label>
        <Textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Anything QA should know" />
      </div>

      {loggedMin === 0 && (
        <p role="note" className="flex items-start gap-1.5 rounded-lg border border-warning/50 bg-warning/10 p-2 text-xs">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />No time is logged on this item. Submit anyway, or add the time first so reports stay right.
        </p>
      )}
      <Button type="submit" size="lg" className="h-11 w-full" disabled={!valid} loading={pending} aria-describedby={!valid ? "submit-missing" : undefined}>
        {pending ? "Submitting…" : `Submit #${submissionNumber}`}
      </Button>
      {/* BUG-14: say what's still missing instead of a silently disabled button. */}
      {!valid && <p id="submit-missing" className="text-center text-xs text-muted-foreground">Still needed: {missing.join(" · ")}</p>}
    </form>
  );
}
