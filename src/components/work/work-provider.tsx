"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useBusy } from "@/hooks/use-busy";
import { fixSummary, issueCounts, qaSkipGate, resubmitGate } from "@/lib/domain/issues";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SubmitForm, type SubmitPayload } from "./submit-form";
import {
  completeAction,
  getItemDetailAction,
  pauseTimerAction,
  finishTestingAction,
  raiseDependencyAction,
  startQaAction,
  startTimerAction,
} from "@/app/actions/work";
import type { ActionResult } from "@/server/action";
import { useIsMobile } from "@/hooks/use-mobile";
import { guardDiscard } from "@/lib/discard";
import type { RunningTimer } from "@/server/queries";
import { parseBranch } from "@/lib/domain/branch";

type Detail = Extract<Awaited<ReturnType<typeof getItemDetailAction>>, { ok: true }>["data"];
type Dlg =
  | null
  | { type: "complete"; detail: Detail }
  | { type: "dep"; detail: Detail; me: string }
  | { type: "switch"; currentTitle: string; retry: () => void }
  | { type: "branch"; itemId: string }
  | { type: "finish"; itemId: string; title: string; submission: number; open: number };

type Ctx = {
  /** Any work action (or the refresh after it) is running. */
  pending: boolean;
  /** This specific action is running, e.g. isBusy(`start:${id}`). */
  isBusy: (key: string) => boolean;
  start: (itemId: string) => void;
  startQa: (itemId: string) => void;
  pause: (reason?: string) => void;
  complete: (itemId: string) => void;
  finishTesting: (itemId: string) => void;
  logIssue: (itemId: string) => void;
  raiseDependency: (itemId: string) => void;
  openItem: (itemId: string) => void;
  running: RunningTimer;
  /** Bumps whenever a work action succeeds, so open views can reload. */
  version: number;
};

const WorkCtx = createContext<Ctx | null>(null);
export const useWork = () => {
  const c = useContext(WorkCtx);
  if (!c) throw new Error("useWork must be used inside <WorkProvider>");
  return c;
};

export function WorkProvider({ children, userId, running: serverRunning }: { children: ReactNode; userId: string; running: RunningTimer }) {
  // BUG-55 / BUG-07: the timer bar stops as soon as Pause succeeds, without waiting for the page refresh.
  const [running, setRunning] = useState(serverRunning);
  useEffect(() => setRunning(serverRunning), [serverRunning]);
  const router = useRouter();
  const busy = useBusy();
  const [dlg, setDlg] = useState<Dlg>(null);
  const [submitDirty, setSubmitDirty] = useState(false);
  const [version, setVersion] = useState(0);
  // BUG-07: every work action revalidates on the server and its response already carries the
  // refreshed page, so the UI updates with the toast. A second router.refresh() only delayed it.
  const after = useCallback((_key: string, msg?: string) => {
    if (msg) toast.success(msg);
    setVersion((v) => v + 1);
  }, []);

  const call = useCallback(
    <T,>(key: string, fn: () => Promise<ActionResult<T>>, onOk: (data: T) => void) => {
      busy.run(key, async () => {
        const r = await fn();
        if (!r.ok) toast.error(r.error);
        else onOk(r.data);
      });
    },
    [busy],
  );

  const withSwitch = useCallback(
    (
      key: string,
      action: (confirm: boolean) => Promise<ActionResult<{ needsConfirm: boolean; currentTitle?: string; needsBranch?: boolean } | undefined>>,
      msg: string,
      onNeedsBranch?: () => void,
    ) => {
      const go = (confirm: boolean) =>
        call(key, () => action(confirm), (d) => {
          if (d?.needsBranch && onNeedsBranch) onNeedsBranch();
          else if (d?.needsConfirm) setDlg({ type: "switch", currentTitle: d.currentTitle ?? "another item", retry: () => go(true) });
          else after(key, msg);
        });
      go(false);
    },
    [call, after],
  );

  // The developer must name their branch before dev work starts; the server asks for it (needsBranch).
  const startWith = (id: string, branch?: string) =>
    withSwitch(`start:${id}`, (c) => startTimerAction(id, c, branch), "Timer started", () => setDlg({ type: "branch", itemId: id }));

  const loadDetail = (key: string, itemId: string, then: (d: Detail) => void) => call(key, () => getItemDetailAction(itemId), then);
  const pending = busy.busy;
  const isBusy = (key: string) => busy.isBusy(key);

  const ctx: Ctx = {
    pending,
    isBusy,
    version,
    running,
    start: (id) => startWith(id),
    startQa: (id) => withSwitch(`qa:${id}`, (c) => startQaAction(id, c), "QA started — timer running"),
    pause: (reason) => call("pause", () => pauseTimerAction(reason), () => { setRunning(null); after("pause", reason ? `Paused · ${reason}` : "Paused"); }),
    // BUG-13: say up front when open issues block a resubmission, before the form is filled in.
    complete: (id) =>
      loadDetail(`complete:${id}`, id, (detail) => {
        const gate = resubmitGate(detail.issues.map((i) => i.status));
        if (!gate.ok) return void toast.error(gate.error);
        setDlg({ type: "complete", detail });
      }),
    // BUG-10: failing a submission is a big step — confirm when open issues will send it back.
    finishTesting: (id) =>
      loadDetail(`finish:${id}`, id, (detail) => {
        const open = issueCounts(detail.issues.map((i) => i.status)).unresolved;
        if (open) setDlg({ type: "finish", itemId: id, title: detail.item.title, submission: detail.item.submissionCount, open });
        else finishNow(id);
      }),
    // Issues live on the task's Issues tab.
    // BUG-11: open the item's Issues tab with the new-issue form ready.
    logIssue: (id) => router.push(`/items/${id}?tab=issues&new=issue`),
    raiseDependency: (id) => loadDetail(`dep:${id}`, id, (detail) => setDlg({ type: "dep", detail, me: userId })),
    // Items open on their own page (they used to open in a side drawer).
    openItem: (id) => router.push(`/items/${id}`),
  };

  const close = () => { setDlg(null); setSubmitDirty(false); };
  function finishNow(id: string) {
    call(`finish:${id}`, () => finishTestingAction(id), (r) => after(`finish:${id}`, r.clean ? "Ready for prod ✅" : "Sent back to the developer with the open issues"));
  }

  return (
    <WorkCtx.Provider value={ctx}>
      {children}

      {dlg?.type === "complete" && (
        <ResponsiveDialog open onOpenChange={guardDiscard(submitDirty, close)} title={`Mark complete · Submission #${dlg.detail.item.submissionCount + 1}`} description={dlg.detail.item.title}>
          <SubmitForm
            submissionNumber={dlg.detail.item.submissionCount + 1}
            qaRequiredDefault={dlg.detail.item.qaRequired}
            qaLocked={!qaSkipGate(dlg.detail.item, dlg.detail.issues.map((i) => i.status)).ok}
            lastFailReason={dlg.detail.submissions[0]?.qa.result === "fail" ? dlg.detail.submissions[0].qa.reason : null}
            fixPrefill={fixSummary(dlg.detail.issues.map((i) => ({ number: i.number, title: i.title, status: i.status, lastFixComment: [...i.events].reverse().find((e) => e.status === "fixed")?.comment ?? undefined })))}
            pending={pending}
            onDirtyChange={setSubmitDirty}
            loggedMin={dlg.detail.item.loggedMin}
            needsBranch={!dlg.detail.item.branch}
            usedCommitIds={dlg.detail.submissions.flatMap((s) => s.commits.map((c) => c.commitId))}
            onSubmit={(p: SubmitPayload) =>
              call("submit", () => completeAction(dlg.detail.item.id, p), (r) => {
                close();
                if (r?.noQaTester) toast.warning("No QA tester is on this project yet — the admin has been told.");
                after("submit", p.qaReady ? "Submitted — sent to QA" : "Submitted — marked Done");
              })
            }
          />
        </ResponsiveDialog>
      )}


      {dlg?.type === "dep" && (
        <DependencyDialog
          detail={dlg.detail}
          me={dlg.me}
          pending={pending}
          onClose={close}
          onSubmit={(input) => call("dep-submit", () => raiseDependencyAction(dlg.detail.item.id, input), () => { close(); after("dep-submit", input.keepWorking ? "Dependency raised" : "Dependency raised — item is Blocked"); })}
        />
      )}

      {dlg?.type === "finish" && (
        <Dialog open onOpenChange={close}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Fail submission #{dlg.submission}?</DialogTitle>
              <DialogDescription>
                “{dlg.title}” has {dlg.open} open issue{dlg.open === 1 ? "" : "s"}. Finishing now fails this submission and sends it back to the developer.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={close}>Keep testing</Button>
              <Button variant="destructive" onClick={() => { const id = dlg.itemId; close(); finishNow(id); }}>Fail & send back</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {dlg?.type === "branch" && (
        <BranchDialog
          pending={pending}
          onClose={close}
          onSubmit={(branch) => { const id = dlg.itemId; close(); startWith(id, branch); }}
        />
      )}

      {dlg?.type === "switch" && (
        <Dialog open onOpenChange={close}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Switch your timer?</DialogTitle>
              <DialogDescription>Your timer is running on “{dlg.currentTitle}”. Only one timer can run at a time — it will be paused (Switching task).</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={close}>Keep current</Button>
              <Button onClick={() => { close(); dlg.retry(); }}>Pause it & switch</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </WorkCtx.Provider>
  );
}

/** Bottom sheet on phones, centred dialog on desktop. */
export function ResponsiveDialog({ open, onOpenChange, title, description, children }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; children: ReactNode }) {
  const mobile = useIsMobile();
  if (mobile) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="bottom" className="max-h-[92dvh] overflow-y-auto rounded-t-2xl">
          <SheetHeader className="text-left">
            <SheetTitle>{title}</SheetTitle>
            {description && <SheetDescription>{description}</SheetDescription>}
          </SheetHeader>
          <div className="px-4 pb-6">{children}</div>
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

function DependencyDialog({ detail, me, pending, onClose, onSubmit }: { detail: Detail; me: string; pending: boolean; onClose: () => void; onSubmit: (i: { providerId: string; description: string; neededBy?: string; keepWorking: boolean }) => void }) {
  const [providerId, setProvider] = useState("");
  const [description, setDescription] = useState("");
  const [neededBy, setNeededBy] = useState("");
  const [keepWorking, setKeep] = useState(false);
  const people = detail.members.filter((m) => m.id !== me);
  return (
    <ResponsiveDialog open onOpenChange={onClose} title="Raise a dependency" description={`You need something to continue “${detail.item.title}”.`}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSubmit({ providerId, description, neededBy, keepWorking }); }}>
        <div className="space-y-2">
          <Label>Who do you need it from?</Label>
          <Select value={providerId} onValueChange={setProvider}>
            <SelectTrigger className="h-10 w-full"><SelectValue placeholder="Pick a teammate" /></SelectTrigger>
            <SelectContent>
              {people.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="need">What do you need?</Label>
          <Textarea id="need" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. The /orders API response format" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="by">Needed by (optional)</Label>
          <Input id="by" type="date" className="h-10" value={neededBy} onChange={(e) => setNeededBy(e.target.value)} />
        </div>
        <Label className="flex items-start gap-2 rounded-lg border p-3 font-normal">
          <Checkbox checked={keepWorking} onCheckedChange={(v) => setKeep(v === true)} className="mt-0.5" />
          <span>
            Keep working in parallel
            <span className="block text-xs text-muted-foreground">Otherwise the item becomes Blocked and your timer pauses.</span>
          </span>
        </Label>
        <Button type="submit" size="lg" className="h-11 w-full" disabled={!providerId || !description.trim()} loading={pending}>Raise dependency</Button>
      </form>
    </ResponsiveDialog>
  );
}

/** Asked when a developer starts a task that has no branch yet. */
export function BranchDialog({ pending, onClose, onSubmit, initial = "", title = "Which branch are you working on?", cta = "Start work" }: { pending: boolean; onClose: () => void; onSubmit: (branch: string) => void; initial?: string; title?: string; cta?: string }) {
  const [branch, setBranch] = useState(initial);
  const check = parseBranch(branch);
  const showError = branch.trim() !== "" && !check.ok;
  return (
    <ResponsiveDialog open onOpenChange={(o) => !o && onClose()} title={title} description="Required so every change can be traced. Paste the branch name or a link to it.">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (check.ok) onSubmit(check.value); }}>
        <div className="space-y-2">
          <Label htmlFor="branch">Branch name</Label>
          <Input id="branch" autoFocus className="h-10 font-mono text-sm" value={branch} onChange={(e) => setBranch(e.target.value)} placeholder="e.g. feature/login-page" aria-invalid={showError} autoComplete="off" spellCheck={false} />
          {showError && !check.ok && <p className="text-xs text-destructive">{check.error}</p>}
        </div>
        <Button type="submit" size="lg" className="h-11 w-full" disabled={!check.ok || (check.ok && check.value === initial)} loading={pending}>{cta}</Button>
      </form>
    </ResponsiveDialog>
  );
}
